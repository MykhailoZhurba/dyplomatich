Vendored from https://github.com/heydamir/unslop (branch main, commit 7b01aa91a3f0074dadc00d6d4b3d098ab12dcbfd).
Author: Damir Sokolovsky (@heydamir). License: CC BY 4.0 (see LICENSE); keep the credit.

Copied unchanged: `skills/unslop/` (skill, references, scripts) and the repo's `LICENSE`. Left out: upstream examples and tests.
It has no hooks and nothing runs by itself; the scripts run only when the skill calls them.

Optional tools, not added to this project's dependencies: `scripts/snapshot.mjs` (copy of a live page) and
`scripts/story.mjs` (before/after video) need Playwright with Chromium, and the video also needs ffmpeg.

To update: copy `skills/unslop/` and `LICENSE` from a newer upstream commit over these files, then refresh this note.
