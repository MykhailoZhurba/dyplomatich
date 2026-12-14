Vendored from https://github.com/pbakaus/impeccable (tag skill-v4.13.15, commit 245075cc2da8bef667e9a20c07d674f7b196ed6f), Apache 2.0 license (see LICENSE).

Copied: the skill (`.claude/skills/impeccable/`) and its five helper agents (`.claude/agents/impeccable-*.md`),
exactly as the upstream repo ships them for Claude Code.

Hooks (added 2026-12-14): upstream's `hooks` block from `.claude/settings.json` is merged into ours
unchanged: SessionStart, PostToolUse on Edit|Write (checks the edited UI file) and Stop (deep pass over
touched UI files). They only report findings to the agent and never block an edit. Turn them off for the
project with `.claude/skills/impeccable/scripts/impeccable hooks off`, or for one shell with
`IMPECCABLE_HOOK_DISABLED=1`. On Windows, Claude Code runs hook commands through Git Bash.

`scripts/engine-checksums.txt` comes from upstream commit d95c70d1e (branch `release/skill-4.13.15-beta`,
"Record engine 0.1.50 checksums"): the tag itself shipped VERSION 0.1.50 with only 0.1.42 digests, so the
launcher refused to download the engine at all.

The scripts call a native engine binary (`scripts/impeccable`, `impeccable.cmd` on Windows). The first run
downloads it from the project's GitHub Releases and checks it against `scripts/engine-checksums.txt`.
It is not committed (see .gitignore).

Live mode (`/impeccable live`): when no chat agent is polling, its Apply button can start the `codex` or
`claude` CLI with permission checks turned off. Set `IMPECCABLE_LIVE_COPY_AGENT=chat` before using live mode
to keep edits in your chat session.

To update: copy `.claude/skills/impeccable/` and `.claude/agents/impeccable-*.md` from a newer
`skill-v*` tag over these files, then refresh this note.
