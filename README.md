# agent-plugins

> **My personal setup.** This is not an official marketplace — it's just a bundle of
> Codex plugins I use (plus a few others), collected here for my own machines.

## What's in here

This repo bundles plugins for Codex and other clients. The `plugins/` directory
contains both git submodules and plugins maintained directly in this repo.

```
agent-plugins/
├── .agents/
│   ├── plugins.json                   # Antigravity discovery manifest
│   └── plugins/marketplace.json       # Codex catalog
├── .antigravity/plugins/              # Antigravity adapters for submodules / hooks
├── .claude-plugin/marketplace.json    # Claude Code catalog
├── .grok-plugin/marketplace.json      # Grok catalog (if you also use Grok)
└── plugins/                           # plugin source
    ├── azure-devops-board/            # includes .antigravity-plugin/plugin.json
    ├── codex-plugin-ssh-manager/
    ├── command-audit/
    ├── devops-ssh/
    ├── hku-gateway-tools/
    └── istoresos/
```

## Install locally

```bash
git clone --recurse-submodules https://github.com/fyq163/agent-plugins.git
cd agent-plugins
codex plugin marketplace add "$PWD"
```

Then install the plugins you need. See the [installation guide](docs/INSTALL.md) for Codex, Claude Code, Grok, Antigravity, and OpenCode, and [MARKETPLACE.md](MARKETPLACE.md#install-by-plugin) for the plugin catalog.

For the HKU Gateway tool adapter on OpenCode 2, see its [installation instructions](plugins/hku-gateway-tools/README.md#install).

## Updating plugins

Codex has no `plugin update` command — refresh then remove+re-add. Or just use
the bundled script:

```bash
scripts/update-codex-plugins.sh                   # all plugins in the catalog
scripts/update-codex-plugins.sh mcp-ssh-manager   # specific one(s)
```

## Reusing skills in other projects (symlink)

Skills are just directories with a `SKILL.md`, so they can be shared across
projects and assistants via symlinks instead of copies — a `git pull` upstream
updates every project at once.

Microsoft maintains [agent-skills](https://github.com/MicrosoftDocs/agent-skills) —
193 production-ready Azure skills (19 service categories) in the standard
`SKILL.md` format, auto-generated from Microsoft Learn and refreshed weekly.
Clone it once:

```bash
git clone https://github.com/MicrosoftDocs/agent-skills.git ~/sources/agent-skills
```

Then symlink whatever you need into a project. Easiest: `cd` into the skills
dir first — `ln -s <source>` then creates the link in the current dir named
after the source's basename, nothing else to type:

```bash
cd /path/to/your/project
mkdir -p .codex/skills .cursor/skills   # one-time

cd .codex/skills
ln -s ~/sources/agent-skills/skills/azure-functions
ln -s ~/sources/agent-plugins/plugins/istoresos router-repair   # explicit name only when renaming

# bulk: link every Azure skill at once
# ln -s ~/sources/agent-skills/skills/* .

cd ../../.cursor/skills
ln -s ~/sources/agent-skills/skills/azure-functions
```

Notes:
- Codex also supports a global dir at `~/.codex/skills/`; Cursor is project-level only.
- Name the link after the skill's `name` field in `SKILL.md` frontmatter
  (the bare `ln -s <source>` form already does this when source dir name matches).
- OpenCode is pickier: it drops skills whose frontmatter contains a `globs:`
  field (see the istoresos wrapper in `~/.config/opencode/skills/` for the
  workaround — cleaned `SKILL.md` + symlinked content dirs).

## Backup MCP servers

These are the MCP servers I keep configured. Re-add them when rebuilding a machine.

### github-cli (gh-mcp)

```bash
codex mcp add github-cli gh mcp
```

Source: https://github.com/shuymn/gh-mcp

### context7

Add to your Codex config (`~/.codex/config.toml`):

```toml
[mcp_servers.context7]
url = "https://mcp.context7.com/mcp"

[mcp_servers.context7.http_headers]
CONTEXT7_API_KEY = "<your-context7-api-key>"
```

## Plugin MCP: `${PLUGIN_ROOT}` gotcha

Plugins that ship an MCP server (e.g. `codex-plugin-ssh-manager`) declare it in
their `.mcp.json` with a placeholder path:

```json
{ "mcpServers": { "mcp-ssh-manager": { "command": "node", "args": ["${PLUGIN_ROOT}/src/index.js"] } } }
```

When Codex launches the plugin's MCP server, it **in practice** expands
`${PLUGIN_ROOT}` to the plugin's install dir under
`~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/`. This is **de-facto
supported behavior in current Codex**, NOT a written contract: the official build
docs only document `PLUGIN_ROOT` (and the compat `CLAUDE_PLUGIN_ROOT`) as an
*environment variable passed to plugin hook commands*, and never show variable
substitution inside `.mcp.json` args. Treat the placeholder as "works on recent
Codex", not "guaranteed by spec".

### Why this matters (0.149.1 bug)

Codex **0.149.1** does not expand `${PLUGIN_ROOT}` in `.mcp.json` args — it joins
the literal string onto the marketplace dir, which crashes the server on startup
(`MODULE_NOT_FOUND` → `connection closed: initialize response`). After any
install/upgrade on a buggy version, patch the cached copy to an absolute path:

```bash
# find it
ls ~/.codex/plugins/cache/fyq-agent-plugins/mcp-ssh-manager/<version>/.mcp.json
# change
"args": ["${PLUGIN_ROOT}/src/index.js"]
# to
"args": ["/Users/fyq/.codex/plugins/cache/fyq-agent-plugins/mcp-ssh-manager/<version>/src/index.js"]
```

Keep the submodule source as-is (with `${PLUGIN_ROOT}`) — that's the correct
syntax for newer Codex. Only the local buggy client needs the cached copy patched.

### Also: deps aren't installed automatically

Codex does **not** run `npm install` for local/git plugins. If the MCP server
won't start even with the right path, install deps in the cache dir:

```bash
cd ~/.codex/plugins/cache/fyq-agent-plugins/mcp-ssh-manager/<version>/
npm install --omit=dev
```
