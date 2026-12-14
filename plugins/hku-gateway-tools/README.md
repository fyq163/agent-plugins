# OpenCode HKU Gateway Tools

OpenCode 2 server plugin that translates tool calls for the HKU Gateway. The plugin reads `HKU_GATEWAY_API_KEY` directly from the server process and uses it as the bearer credential for the HKU Gateway.

## Install

For a local copy, put the plugin directory in `plugins` in `~/.config/opencode/opencode.json`. For a packed `.tgz`, extract it and use the path to the extracted `package` directory. For the npm release, run `opencode plugin add opencode-hku-gateway-tools@0.1.0` after publication. Use one entry for the adapter.

Set `HKU_GATEWAY_API_KEY` in the environment used to start the OpenCode server. The `env` field below lets OpenCode discover the provider. Merge the provider and model settings with your existing configuration.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "HKU_GATEWAY/gpt-5.6-sol-1",
  "default_agent": "build",
  "providers": {
    "HKU_GATEWAY": {
      "env": ["HKU_GATEWAY_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "https://msc-genai-gateway-api.hkubs.hku.hk/v1" },
      "models": {
        "gpt-5.6-sol-1": {
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }
        }
      }
    }
  },
  "plugins": ["/absolute/path/to/opencode-hku-gateway-tools"]
}
```

Run `opencode reload` after editing the configuration. If you set or changed the key after the server started, run `opencode service restart` from the shell that has the variable. Confirm the plugin with `opencode plugin list`.

## Publish to npm

From the source directory, run `npm test` and `npm pack --dry-run`. Then log in with `npm login` and publish with `npm publish --access public`. If the pack command shows a version you have already published, bump `version` in `package.json` before publishing again.

## Verify

Run `npm test` in the plugin directory. In a disposable project, start `opencode` and ask it to read a test file, change its contents using a tool, and read it again. Check both the tool activity and the file on disk.

For HKU requests, the plugin removes OpenCode's dynamically assembled instruction sources, including AGENTS.md, while keeping the built-in tool contract and normal permission checks. Review project instructions separately when they are relevant.

The plugin limits serialized conversation prompts to 32,000 characters. Older conversation turns may be summarized by additional calls to the same HKU Gateway; summaries can omit details and consume additional quota. An oversized current request or active tool chain fails explicitly. The tools endpoint returns a complete JSON response rather than a streaming response. Tool-enabled requests currently support text content, and displayed token usage may be incomplete.
