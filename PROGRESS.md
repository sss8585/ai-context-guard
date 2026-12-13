# Development status

Development is paused at `2.0.0-dev.0`. The preview is maintained on `v2-development`. The `v1.0.0` tag and stable release remain available.

## Implemented

- Offline category inventories and estimated context size.
- Task-based file recommendations with relative static JavaScript and TypeScript dependencies, excerpt guidance, and Codex and Claude Code notes.
- Separate diagnostics for reachable Gitignore-excluded instructions, credential regression cases, and local baseline comparisons.

## Pending

- Decide how to migrate consumers that require JSON schema version 1. The preview emits schema version 2 and reads V1 baselines for aggregate comparison.
- Extend dependency resolution, task ranking, and agent scope handling as described in the [V2 roadmap](docs/roadmap-v2.md).
- Evaluate credential heuristics against more synthetic cases.
- Desktop, MCP, VS Code, and other editor or agent integrations remain roadmap items.
