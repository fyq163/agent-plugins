# MCP SSH Manager

When a task involves remote servers (running commands over SSH, transferring or syncing files, tailing logs, checking service/system health, managing tunnels, backups, or remote databases), prefer the `mcp-ssh-manager` MCP server's `ssh_*` tools over raw `ssh`, `scp`, or `rsync` shell commands.

- Call `ssh_list_servers` first to discover exact configured server names before running remote commands.
- Respect `readonly` and `restricted` server policy refusals; never try to work around a denied command.
- Confirm the target host and action with the user before destructive remote operations.
