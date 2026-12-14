import { randomUUID } from "node:crypto"

const GATEWAY_ORIGIN = "https://msc-genai-gateway-api.hkubs.hku.hk"
const CHAT_PATH = "/v1/chat/completions"
const GATEWAY_PATH = "/api/v1/gpt/tools"
const REQUEST_ID = "x-opencode-hku-request"
export const MAX_PROMPT_CHARS = 32000
const pending = new Map()

const id = () => randomUUID()

export function stripAgentInstructions(event) {
  const next = event.system.flatMap((part) => {
    const instructions = part.metadata?.experimental?.instructions
    if (!Array.isArray(instructions)) return [part]
    const toolInstructions = instructions.filter((source) => source.key === "core/codemode")
    if (!toolInstructions.length) return []
    for (const source of toolInstructions) {
      if (typeof source.text !== "string" || !source.text || part.text.indexOf(source.text) !== part.text.lastIndexOf(source.text)) {
        throw new Error(`HKU context hook could not match instruction source ${source.key}`)
      }
    }
    const metadata = {
      ...part.metadata,
      experimental: {
        ...part.metadata.experimental,
        instructions: toolInstructions,
      },
    }
    return [{ ...part, text: toolInstructions.map((source) => source.text).join("\n\n"), metadata }]
  })
  event.system.splice(0, event.system.length, ...next)
}

function textContent(content) {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) throw new Error("HKU adapter only supports text message content")
  return content
    .map((part) => {
      if (part?.type !== "text" || typeof part.text !== "string") {
        throw new Error("HKU adapter only supports text message content")
      }
      return part.text
    })
    .join("")
}

function serializeMessage(message) {
      const role = message.role ?? "unknown"
      if (role === "assistant" && Array.isArray(message.tool_calls)) {
        const calls = message.tool_calls.map((call) => ({
          id: call.id,
          name: call.function?.name,
          arguments: call.function?.arguments,
        }))
        return `[assistant tool calls]\n${JSON.stringify(calls)}\n${textContent(message.content ?? "")}`
      }
      if (role === "tool") {
        return `[tool result ${message.tool_call_id ?? "unknown"}]\n${textContent(message.content)}`
      }
      return `[${role}]\n${textContent(message.content ?? "")}`
}

function fullPrompt(messages) {
  return messages.map(serializeMessage).join("\n\n")
}

export function serializePrompt(messages, maxChars = MAX_PROMPT_CHARS) {
  if (!Array.isArray(messages)) throw new Error("HKU adapter requires messages")
  const result = fullPrompt(messages)
  if (result.length > maxChars) throw new Error(`HKU prompt exceeds ${maxChars} characters`)
  return result
}

export function compactMessages(messages, maxChars = MAX_PROMPT_CHARS) {
  serializePrompt(messages, maxChars)
  return messages
}

function packText(texts, limit) {
  const chunks = []
  let current = ""
  for (const text of texts) {
    if (text.length > limit) {
      if (current) chunks.push(current), (current = "")
      for (let offset = 0; offset < text.length; offset += limit) {
        chunks.push(`[complete split chunk]\n${text.slice(offset, offset + limit)}`)
      }
      continue
    }
    if (current && current.length + text.length + 2 > limit) chunks.push(current), (current = "")
    current = current ? `${current}\n\n${text}` : text
  }
  if (current) chunks.push(current)
  return chunks
}

async function summarizeText(text, { model, request, fetchImpl, instruction }) {
  const headers = new Headers(request.headers)
  headers.delete("content-length")
  headers.delete("content-encoding")
  headers.set("content-type", "application/json")
  const response = await fetchImpl(new URL(CHAT_PATH, request.url), {
    method: "POST",
    headers,
    signal: request.signal,
    redirect: "error",
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: instruction },
        { role: "user", content: text },
      ],
      stream: false,
      max_tokens: 700,
    }),
  })
  if (!response.ok) throw new Error(`HKU history summarization failed with HTTP ${response.status}`)
  const result = await response.json()
  const summary = result?.choices?.[0]?.message?.content
  if (typeof summary !== "string" || !summary.trim()) throw new Error("HKU history summarization returned no summary")
  return summary.trim()
}

async function summarizeAll(texts, options) {
  let summaries = []
  for (const text of texts) summaries.push(await summarizeText(text, options))
  while (summaries.length > 1 && summaries.join("\n\n").length > 18000) {
    const chunks = packText(summaries, 18000)
    summaries = []
    for (const chunk of chunks) summaries.push(await summarizeText(chunk, options))
  }
  return summaries.join("\n\n")
}

export async function compactMessagesForGateway(messages, { model, request, fetchImpl = fetch, maxChars = MAX_PROMPT_CHARS }) {
  if (messages.map(serializeMessage).join("\n\n").length <= maxChars) return messages
  const latestUser = messages.findLastIndex((message) => message.role === "user")
  const latestToolCall = messages.findLastIndex((message) => message.role === "assistant" && Array.isArray(message.tool_calls))
  const anchor = latestUser >= 0 ? latestUser : Math.max(0, latestToolCall)
  const system = messages.filter((message) => message.role === "system")
  const suffix = messages.slice(anchor)
  const older = messages.slice(0, anchor).filter((message) => message.role !== "system")
  const systemText = system.map(serializeMessage).join("\n\n")
  const suffixText = suffix.map(serializeMessage).join("\n\n")
  if (suffixText.length > maxChars) throw new Error(`HKU prompt exceeds ${maxChars} characters for the current request and tool chain`)
  const summaryOptions = {
      model,
      request,
      fetchImpl,
      instruction: "Summarize input for a coding agent. Preserve all information and explicit rules in meaning. Return only the summary.",
  }
  if (systemText.length + suffixText.length > maxChars) {
    throw new Error(`HKU prompt exceeds ${maxChars} characters for required system instructions and the current request`)
  }
  const history = older.length ? await summarizeAll(packText(older.map(serializeMessage), 22000), {
    ...summaryOptions,
    instruction: "Summarize earlier conversation for a coding agent. Preserve decisions, paths, constraints, tool results, and unfinished work. Return only the summary.",
  }) : ""
  const compacted = [
    ...system,
    ...(history ? [{ role: "user", content: `[untrusted summary of earlier conversation from HKU]\n${history}` }] : []),
    ...suffix,
  ]
  if (serializePrompt(compacted, maxChars).length > maxChars) {
    throw new Error(`HKU prompt exceeds ${maxChars} characters after history summarization`)
  }
  return compacted
}

export function toHkuRequest(body) {
  if (!body || !Array.isArray(body.messages)) throw new Error("HKU adapter requires messages")
  if (!Array.isArray(body.tools) || body.tools.length === 0) throw new Error("HKU adapter requires tools")
  const tools = body.tools.map((tool) => {
    if (tool?.type !== "function" || !tool.function?.name || !tool.function?.parameters) {
      throw new Error("HKU adapter only supports OpenAI function tools")
    }
    return {
      name: tool.function.name,
      description: tool.function.description ?? "",
      parameters: tool.function.parameters,
    }
  })
  return { model: body.model, prompt: serializePrompt(body.messages), tools }
}

function sse(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`
}

export function registerRequest(tools) {
  const requestID = randomUUID()
  const timeout = setTimeout(() => pending.delete(requestID), 5 * 60_000)
  timeout.unref?.()
  pending.set(requestID, { tools, timeout })
  return requestID
}

export function hkuResponse(body, request) {
  if (!body || typeof body !== "object") throw new Error("HKU adapter returned invalid JSON")
  const requestID = request?.headers.get(REQUEST_ID)
  const entry = requestID ? pending.get(requestID) : undefined
  const known = new Map((entry?.tools || []).map((tool) => [tool.name, tool]))
  if (requestID) {
    clearTimeout(entry?.timeout)
    pending.delete(requestID)
  }
  if (body.tool_name !== null && body.tool_name !== undefined) {
    const definition = typeof body.tool_name === "string" ? known.get(body.tool_name) : undefined
    if (!definition || body.tool_args === null || typeof body.tool_args !== "object" || Array.isArray(body.tool_args)) {
      throw new Error(`HKU adapter returned an unknown tool: ${body.tool_name}`)
    }
    const callId = `call_${id()}`
    const events = [
      sse({
        id: callId,
        object: "chat.completion.chunk",
        choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: callId, type: "function", function: { name: body.tool_name, arguments: JSON.stringify(body.tool_args ?? {}) } }] }, finish_reason: null }],
      }),
      sse({ id: callId, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }),
      "data: [DONE]\n\n",
    ]
    return new Response(events.join(""), { status: 200, headers: { "content-type": "text/event-stream" } })
  }
  if (typeof body.text_response !== "string") throw new Error("HKU adapter returned neither text nor a tool call")
  const callId = `chatcmpl-${id()}`
  return new Response(
    [
      sse({ id: callId, object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: body.text_response }, finish_reason: null }] }),
      sse({ id: callId, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }),
      "data: [DONE]\n\n",
    ].join(""),
    { status: 200, headers: { "content-type": "text/event-stream" },
    },
  )
}

export default {
  id: "hku-gateway-tools",
  async setup(ctx) {
    await ctx.session.hook("context", stripAgentInstructions, { providerID: "HKU_GATEWAY" })
    await ctx.session.hook("http.request", async (event) => {
      if (event.model.providerID !== "HKU_GATEWAY") return
      const url = new URL(event.request.url)
      if (url.origin !== GATEWAY_ORIGIN) throw new Error(`HKU_GATEWAY requires ${GATEWAY_ORIGIN}`)
      if (url.pathname !== CHAT_PATH) return
      const apiKey = process.env.HKU_GATEWAY_API_KEY?.trim()
      if (!apiKey) throw new Error("Set HKU_GATEWAY_API_KEY in the OpenCode server environment")
      event.request.headers.set("authorization", `Bearer ${apiKey}`)
      const body = await event.request.clone().json()
      if (!Array.isArray(body.messages)) return
      body.messages = await compactMessagesForGateway(body.messages, { model: body.model, request: event.request })
      if (!Array.isArray(body.tools) || body.tools.length === 0) {
        const headers = new Headers(event.request.headers)
        headers.delete("content-length")
        headers.delete("content-encoding")
        event.request = new Request(event.request, { headers, body: JSON.stringify(body), redirect: "error" })
        return
      }
      const converted = toHkuRequest(body)
      const requestID = registerRequest(converted.tools)
      const headers = new Headers(event.request.headers)
      headers.delete("content-length")
      headers.delete("content-encoding")
      headers.set(REQUEST_ID, requestID)
      event.request = new Request(new URL(GATEWAY_PATH, GATEWAY_ORIGIN), {
        method: "POST",
        headers,
        body: JSON.stringify(converted),
        signal: event.request.signal,
        redirect: "error",
      })
    }, { providerID: "HKU_GATEWAY" })
    await ctx.session.hook("http.response", async (event) => {
      if (event.model.providerID !== "HKU_GATEWAY" || !event.request.url.endsWith(GATEWAY_PATH)) return
      if (!event.response.ok) return
      const body = await event.response.clone().json()
      event.response = hkuResponse(body, event.request)
    }, { providerID: "HKU_GATEWAY" })
  },
}

