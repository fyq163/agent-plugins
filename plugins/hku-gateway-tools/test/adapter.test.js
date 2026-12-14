import test from "node:test"
import assert from "node:assert/strict"
import plugin, { compactMessages, compactMessagesForGateway, hkuResponse, MAX_PROMPT_CHARS, registerRequest, serializePrompt, stripAgentInstructions, toHkuRequest } from "../index.js"

const tool = { type: "function", function: { name: "read", description: "read a file", parameters: { type: "object", properties: { path: { type: "string" } } } } }

test("authenticates chat and tool requests from the server environment for the HKU origin only", async (t) => {
  const originalKey = process.env.HKU_GATEWAY_API_KEY
  t.after(() => {
    if (originalKey === undefined) delete process.env.HKU_GATEWAY_API_KEY
    else process.env.HKU_GATEWAY_API_KEY = originalKey
  })
  process.env.HKU_GATEWAY_API_KEY = "test-hku-environment-key"
  const hooks = new Map()
  await plugin.setup({ session: { hook: (name, callback) => hooks.set(name, callback) } })
  const prepare = hooks.get("http.request")
  const gateway = "https://msc-genai-gateway-api.hkubs.hku.hk"
  const eventFor = (origin, tools = [], providerID = "HKU_GATEWAY") => ({
    model: { providerID },
    request: new Request(`${origin}/v1/chat/completions`, {
      method: "POST",
      headers: { authorization: "Bearer ignored-config-key" },
      body: JSON.stringify({ model: "gpt", messages: [{ role: "user", content: "hi" }], tools }),
    }),
  })
  for (const [tools, path] of [[[], "/v1/chat/completions"], [[tool], "/api/v1/gpt/tools"]]) {
    const event = eventFor(gateway, tools)
    await prepare(event)
    assert.equal(event.request.url, gateway + path)
    assert.equal(event.request.headers.get("authorization"), "Bearer test-hku-environment-key")
  }
  const foreign = eventFor("https://example.test")
  await assert.rejects(prepare(foreign), /HKU_GATEWAY requires/)
  assert.equal(foreign.request.headers.get("authorization"), "Bearer ignored-config-key")
  const otherProvider = eventFor(gateway, [], "other")
  await prepare(otherProvider)
  assert.equal(otherProvider.request.headers.get("authorization"), "Bearer ignored-config-key")
  process.env.HKU_GATEWAY_API_KEY = " "
  await assert.rejects(prepare(eventFor(gateway)), /Set HKU_GATEWAY_API_KEY/)
})

test("keeps only core codemode instructions and preserves base system parts", () => {
  const metadata = { experimental: { instructions: [{ key: "core/instructions", text: "AGENTS BODY" }, { key: "core/codemode", text: "TOOL RULES" }, { key: "core/date", text: "DATE" }] } }
  const event = { system: [{ type: "text", text: "AGENTS BODY\n\nTOOL RULES\n\nDATE", metadata }, { type: "text", text: "OpenCode tools" }], tools: { read: { description: "read" } } }
  stripAgentInstructions(event)
  assert.equal(event.system.length, 2)
  assert.equal(event.system[0].text, "TOOL RULES")
  assert.equal(event.system[1].text, "OpenCode tools")
  assert.deepEqual(event.system[0].metadata.experimental.instructions.map((source) => source.key), ["core/codemode"])
  assert.deepEqual(event.tools, { read: { description: "read" } })
})

test("preserves unrelated system parts without instruction metadata", () => {
  const event = { system: [{ type: "text", text: "base" }, { type: "text", text: "tools" }] }
  stripAgentInstructions(event)
  assert.deepEqual(event.system.map((part) => part.text), ["base", "tools"])
})

test("serializes assistant tool calls and tool results", () => {
  const prompt = serializePrompt([
    { role: "system", content: "You are useful" },
    { role: "assistant", content: "", tool_calls: [{ id: "c1", function: { name: "read", arguments: '{"path":"x"}' } }] },
    { role: "tool", tool_call_id: "c1", content: "hello" },
  ])
  assert.match(prompt, /assistant tool calls/)
  assert.match(prompt, /tool result c1/)
  assert.match(prompt, /hello/)
})

test("preserves short history byte-for-byte", () => {
  const messages = [{ role: "user", content: "first" }, { role: "assistant", content: "answer" }, { role: "user", content: "current" }]
  assert.deepEqual(compactMessages(messages), messages)
  assert.match(serializePrompt(messages), /first/)
})

test("fails clearly when required content alone exceeds the gateway limit", () => {
  assert.throws(
    () => serializePrompt([{ role: "user", content: "x".repeat(MAX_PROMPT_CHARS + 1) }]),
    /exceeds 32000 characters/,
  )
})

test("does not silently compact messages without the gateway summarizer", () => {
  assert.throws(
    () => compactMessages([{ role: "user", content: "old".repeat(MAX_PROMPT_CHARS) }, { role: "user", content: "current" }]),
    /exceeds 32000 characters/,
  )
})

test("summarizes older history through the gateway while retaining the tool chain", async () => {
  const messages = [
    { role: "system", content: "system" },
    { role: "user", content: "old".repeat(20000) },
    { role: "user", content: "current" },
    { role: "assistant", content: "", tool_calls: [{ id: "c1", function: { name: "read", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "c1", content: "tool result" },
  ]
  let called = false
  const request = new Request("https://gateway.test/v1/chat/completions", { headers: { authorization: "Bearer test" } })
  const compacted = await compactMessagesForGateway(messages, {
    model: "gpt",
    request,
    fetchImpl: async (_url, init) => {
      called = true
      assert.equal(JSON.parse(init.body).messages[0].role, "system")
      return new Response(JSON.stringify({ choices: [{ message: { content: "old decisions" } }] }), { status: 200 })
    },
  })
  assert.equal(called, true)
  const prompt = serializePrompt(compacted)
  assert.match(prompt, /old decisions/)
  assert.match(prompt, /current/)
  assert.match(prompt, /tool result/)
  assert.ok(prompt.length <= MAX_PROMPT_CHARS)
})

test("fails clearly when required system instructions exceed the gateway limit", async () => {
  await assert.rejects(
    compactMessagesForGateway(
      [{ role: "system", content: "permissions and safety rules ".repeat(2000) }, { role: "user", content: "current" }],
      { model: "gpt", request: new Request("https://gateway.test/v1/chat/completions") , fetchImpl: async () => { throw new Error("must not summarize system") } },
    ),
    /required system instructions/,
  )
})

test("converts function tools to HKU flat schema", () => {
  const result = toHkuRequest({ model: "gpt", messages: [{ role: "user", content: "read x" }], tools: [tool] })
  assert.equal(result.model, "gpt")
  assert.equal(result.tools[0].name, "read")
  assert.deepEqual(result.tools[0].parameters.type, "object")
})

test("correlation header is a short opaque ID, not a tool schema", () => {
  const requestID = registerRequest([tool])
  assert.match(requestID, /^[0-9a-f-]{36}$/)
  assert.ok(!requestID.includes("read"))
})

test("rejects unsupported tools and content", () => {
  assert.throws(() => toHkuRequest({ messages: [], tools: [{ type: "custom" }] }), /function tools/)
  assert.throws(() => toHkuRequest({ messages: [{ role: "user", content: [{ type: "image_url" }] }], tools: [tool] }), /text message/)
})

test("maps HKU text and tool responses to OpenAI SSE", async () => {
  const textRequest = new Request("https://x/api/v1/gpt/tools", { headers: { "x-opencode-hku-request": registerRequest([{ name: "read", parameters: { type: "object" } }]) } })
  const text = await (await hkuResponse({ text_response: "done", tool_name: null, tool_args: null }, textRequest)).text()
  assert.match(text, /"content":"done"/)
  assert.match(text, /data: \[DONE\]/)
  const toolRequest = new Request("https://x/api/v1/gpt/tools", { headers: { "x-opencode-hku-request": registerRequest([{ name: "read" }]) } })
  const toolSse = await (await hkuResponse({ text_response: null, tool_name: "read", tool_args: { path: "x" } }, toolRequest)).text()
  assert.match(toolSse, /"name":"read"/)
  assert.match(toolSse, /"finish_reason":"tool_calls"/)
})

test("rejects unknown tool returned by HKU", () => {
  const request = new Request("https://x/api/v1/gpt/tools", { headers: { "x-opencode-hku-request": registerRequest([{ name: "read" }]) } })
  assert.throws(() => hkuResponse({ text_response: null, tool_name: "delete", tool_args: {} }, request), /unknown tool/)
})

test("rejects tool arguments that violate the declared schema", () => {
  const request = new Request("https://x/api/v1/gpt/tools", { headers: { "x-opencode-hku-request": registerRequest([{ name: "read", parameters: { type: "object", required: ["path"], properties: { path: { type: "string" } } } }]) } })
  assert.throws(() => hkuResponse({ text_response: null, tool_name: "read", tool_args: [] }, request), /unknown tool/)
})
