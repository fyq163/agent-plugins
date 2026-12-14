# Command Audit

Prefer dedicated file-editing tools (`edit_file` and `write_file`) over shell commands (`run_command`) when creating or modifying files.

- Avoid shell redirection (`>`, `>>`), `tee`, or heredoc scripts (`cat <<EOF`, `python3 - <<'PY'`) for writing or editing files.
- Reserve `run_command` for running builds, tests, git operations, inspections, and CLI tools.
