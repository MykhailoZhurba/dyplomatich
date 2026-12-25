# Claude Code setup for this repository

This folder holds project-level Claude Code configuration. When you open the
repository in Claude Code and trust the folder, Claude Code offers to install
the two plugins below from their GitHub marketplaces.

## Plugins

| Plugin | Source | What it does |
|---|---|---|
| `claude-model-router-hook@claude-model-router-hook` | [tzachbon/claude-model-router-hook](https://github.com/tzachbon/claude-model-router-hook) (tracks `main`) | Classifies each prompt (mechanical, implementation, debugging, architecture, extreme) and recommends a model and effort. Also routes `Agent`/`Task` sub-agents to a matching model. |
| `ecc@ecc` | [affaan-m/ECC](https://github.com/affaan-m/ECC) (pinned to `v2.2.3`) | Large workflow pack: about 70 agents, 300+ skills, slash commands, and lifecycle hooks (safety gates, format/typecheck on stop, session memory, cost tracking). |

## Files

- `settings.json` registers both marketplaces and enables both plugins.
- `model-router.json` is the router's project config. It is in `warn` mode, so
  the router only suggests a model and never rewrites your settings. Change
  `apply_mode` to `autoswitch` if you want it to write the model for the next
  session into `~/.claude/settings.json`.
- `rules/ecc/common/` holds ECC's general rule pack (Claude Code plugins cannot
  ship rules, so ECC asks you to copy them). Add a language pack from
  `rules/<language>` in the ECC repo once the game's stack is chosen.

## Things to know

- Both plugins run local hook scripts: the router needs `python3`, ECC needs
  Node.js 18+.
- The router may call `claude -p --model haiku` to classify ambiguous prompts,
  which uses a small amount of your Claude usage. Set
  `classifier.cli_fallback` to `false` in `model-router.json` to turn that off.
- The router logs a 30-character prompt snippet per decision to
  `~/.claude/hooks/model-router-hook.log`.
- ECC hooks run on every tool call and at session stop. The "GateGuard" hook
  asks Claude to state facts before its first edit or a destructive command,
  and the stop hook can run formatters and type checks. Choose a lighter
  profile with `export ECC_HOOK_PROFILE=minimal`, disable single hooks with
  `ECC_DISABLED_HOOKS="id1,id2"`, or turn hooks off in the plugin's
  `hooks_enabled` option.
- To remove either plugin, delete its entries from `settings.json`.

## Vendored skills

- `skills/ponytail*`: see `skills/ponytail/SOURCE.md`.
- `skills/impeccable/` and `agents/impeccable-*.md`: the
  [Impeccable](https://github.com/pbakaus/impeccable) design skill (tag
  `skill-v4.13.15`). Run `/impeccable init` once to write `PRODUCT.md`, then
  e.g. `/impeccable critique the lobby screen` or `/impeccable audit the map
  editor`. Its automatic design-check hooks are not installed; see
  `skills/impeccable/SOURCE.md` for what was left out and how the engine
  binary is fetched.
- `skills/unslop/`: the [unslop](https://github.com/heydamir/unslop) design
  skill by Damir Sokolovsky (CC BY 4.0). Run e.g. `/unslop the lobby screen`:
  it lists what looks AI-generated, proposes a direction and waits for your
  answer before editing. No hooks; see `skills/unslop/SOURCE.md`.
