Vendored from https://github.com/pbakaus/impeccable (tag skill-v4.13.15, commit 245075cc2da8bef667e9a20c07d674f7b196ed6f), Apache 2.0 license (see LICENSE).

Copied: the skill (`.claude/skills/impeccable/`) and its five helper agents (`.claude/agents/impeccable-*.md`),
exactly as the upstream repo ships them for Claude Code.

Not installed: upstream's `.claude/settings.json` hooks (SessionStart, PostToolUse on Edit/Write, Stop),
which run the design detector on every edit and at turn end. Without them the detector runs only when
you ask, e.g. `/impeccable audit`. To add them later, copy the `hooks` block from upstream's
`.claude/settings.json` into ours.

The scripts call a native engine binary (`scripts/impeccable`, `impeccable.cmd` on Windows). The first run
downloads it from the project's GitHub Releases and checks it against `scripts/engine-checksums.txt`.
It is not committed (see .gitignore).

Live mode (`/impeccable live`): when no chat agent is polling, its Apply button can start the `codex` or
`claude` CLI with permission checks turned off. Set `IMPECCABLE_LIVE_COPY_AGENT=chat` before using live mode
to keep edits in your chat session.

To update: copy `.claude/skills/impeccable/` and `.claude/agents/impeccable-*.md` from a newer
`skill-v*` tag over these files, then refresh this note.
