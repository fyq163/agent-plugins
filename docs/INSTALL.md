# Install FYQ Agent Plugins

Choose the section for your client. Codex, Claude Code, and Grok use the marketplace catalogs. Antigravity uses `.agents/plugins.json` discovery manifests (plus `agy plugin install` for external GitHub plugins). OpenCode uses the plugins and skills described below.

## Codex

Clone the repository and register the local marketplace.

```bash
git clone https://github.com/fyq163/agent-plugins.git
cd agent-plugins
codex plugin marketplace add "$PWD"
```

Run the command for each plugin you want.

```bash
codex plugin add command-audit@fyq-agent-plugins
codex plugin add mcp-ssh-manager@fyq-agent-plugins
codex plugin add istoresos@fyq-agent-plugins
codex plugin add i-have-adhd@fyq-agent-plugins
codex plugin add ponytail@fyq-agent-plugins
codex plugin add azure-devops-board@fyq-agent-plugins
```

To install `devops-ssh`, initialize its submodule from the checkout using an account with access to the Azure DevOps repository.

```bash
git submodule update --init plugins/devops-ssh
codex plugin add devops-ssh@fyq-agent-plugins
```

- For `mcp-ssh-manager`, install Node.js and npm, then run `npm install --omit=dev` from the installed version directory under `~/.codex/plugins/cache/fyq-agent-plugins/mcp-ssh-manager/`.
- After installing `ponytail`, open `/hooks` in Codex, trust the two lifecycle hooks, and start a new thread.

## Claude Code

Register the marketplace, then run the install commands for the plugins you want. Installing `devops-ssh` requires access to its Azure DevOps repository.

```bash
claude plugin marketplace add fyq163/agent-plugins

claude plugin install istoresos@fyq-agent-plugins
claude plugin install mcp-ssh-manager@fyq-agent-plugins
claude plugin install devops-ssh@fyq-agent-plugins
```

## Grok

Register the marketplace, then use its Grok marketplace name, `fyq-skills`, in the install commands. Installing `devops-ssh` requires access to its Azure DevOps repository.

```bash
grok plugin marketplace add fyq163/agent-plugins

grok plugin install istoresos@fyq-skills --trust
grok plugin install mcp-ssh-manager@fyq-skills --trust
grok plugin install devops-ssh@fyq-skills --trust
```

## Antigravity

Antigravity does not use third-party `marketplace.json` feeds, and instead loads multi-plugin repositories via `plugins.json` discovery manifests.

Clone the repository with submodules:

```bash
git clone --recurse-submodules https://github.com/fyq163/agent-plugins.git
```

Then inherit `.agents/plugins.json` globally in `~/.gemini/config/plugins.json` (Antigravity does not expand `~`, so use an absolute path):

```json
{
  "inherits": [
    {
      "path": "/absolute/path/to/agent-plugins/.agents/plugins.json"
    }
  ]
}
```

This automatically activates all bundled plugins (`mcp-ssh-manager`, `devops-ssh`, `istoresos`, `azure-devops-board`, and `command-audit`). You can also filter with `include_only` or `exclude`.

For the two external GitHub plugins in this catalog (which ship Antigravity support upstream):

```bash
agy plugin install https://github.com/ayghri/i-have-adhd
agy plugin install https://github.com/DietrichGebert/ponytail
```

## OpenCode

OpenCode uses each plugin's native installer or skill directories. Choose the entries you need below.

### mcp-ssh-manager

Install an OpenCode version that supports V2 plugins and make sure Node.js is on your PATH. Download and run the installer.

```bash
curl -fsSL https://raw.githubusercontent.com/fyq163/mcp-ssh-manager-as-plugins/codex-oc-plugins/scripts/install-opencode.sh -o install-opencode.sh
bash install-opencode.sh
```

Restart OpenCode. The installer puts the server and TUI components in `~/.config/opencode/plugins/mcp-ssh-manager/` and records the Node.js executable path. No separate npm install or MCP configuration is needed. [Upstream installer](https://github.com/fyq163/mcp-ssh-manager-as-plugins/blob/codex-oc-plugins/scripts/install-opencode.sh)

### ponytail

For OpenCode 2, install the upstream plugin.

```bash
opencode plugin add @dietrichgebert/ponytail
```

For OpenCode 1, add `"plugin": ["@dietrichgebert/ponytail"]` to `opencode.json`, preserving any existing entries. Restart OpenCode and use `/ponytail` to select a mode. The plugin also supplies review, audit, debt, gain, and help skills. [Ponytail installation guide](https://github.com/DietrichGebert/ponytail/blob/main/INSTALL.md#opencode)

### i-have-adhd

The upstream plugin supports OpenCode V1 1.18.29+ and V2. Install it globally.

```bash
git clone https://github.com/ayghri/i-have-adhd ~/.config/opencode/vendor/i-have-adhd
mkdir -p ~/.config/opencode/plugins
cat > ~/.config/opencode/plugins/i-have-adhd.js <<'EOF'
export { default } from '../vendor/i-have-adhd/.opencode/plugins/i-have-adhd.mjs';
EOF
```

Start a new session and use `/i-have-adhd`. The upstream guide also describes a skill-only installation, optional always-on mode, updates, and removal. [i-have-adhd installation guide](https://github.com/ayghri/i-have-adhd/blob/main/INSTALL.md)

### Azure DevOps skills

The `azure-devops-board` plugin contains three skills. Clone this marketplace if you have not already, then link the skills from its checkout.

```bash
git clone https://github.com/fyq163/agent-plugins.git
cd agent-plugins
mkdir -p ~/.config/opencode/skills
ln -s "$PWD/plugins/azure-devops-board/skills/azure-boards" ~/.config/opencode/skills/azure-boards
ln -s "$PWD/plugins/azure-devops-board/skills/azure-devops" ~/.config/opencode/skills/azure-devops
ln -s "$PWD/plugins/azure-devops-board/skills/azure-pipelines" ~/.config/opencode/skills/azure-pipelines
```

Keep the checkout in place so the links remain valid. These skills use network access to fetch Microsoft documentation and may require the Microsoft Docs MCP server or an available web-fetch tool.

### istoresos / router-repair

The upstream repository contains the `router-repair` skill. Its current `SKILL.md` has a `globs` field and lacks a closing frontmatter delimiter, so prepare a compatible copy for OpenCode. This keeps its reference files and templates together.

```bash
mkdir -p ~/.config/opencode/skills
git clone https://github.com/fyq163/router-repair.git ~/.config/opencode/skills/router-repair
python3 - <<'PY'
from pathlib import Path

path = Path.home() / ".config/opencode/skills/router-repair/SKILL.md"
content = path.read_text()
header, body = content.split("\n# Router Repair", 1)
header = header.split("\nglobs:", 1)[0]
path.write_text(header + "\n---\n\n# Router Repair" + body)
PY
```

The frontmatter adjustment follows the current upstream file layout. Review it again when updating the checkout. [router-repair repository](https://github.com/fyq163/router-repair)

### Other entries

- `devops-ssh` is an Azure DevOps submodule that requires repository access. Check its own skill files and instructions after initializing it. Its OpenCode setup has not been verified here.
- `command-audit` supplies a Codex hook. The marketplace does not document an OpenCode adapter.

Restart OpenCode after adding skills and ask it to use the relevant skill in a new session.

## More information

- [Plugin catalog and setup notes](https://github.com/fyq163/agent-plugins/blob/main/MARKETPLACE.md)
- [Updating Codex plugins and troubleshooting MCP startup](https://github.com/fyq163/agent-plugins#updating-plugins)
