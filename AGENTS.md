# web-codex Workspace Rules

## Architecture Documentation Auto-Sync
- After **any** source code modification in this repository (`core/`, `server.mjs`, `tunnel/`, `windows/`, `linux/`, `scripts/`, `test/`):
  1. Run `node scripts/update-architecture.mjs` (or `npm run docs:arch`) to refresh the auto-generated tables (`<!-- AUTO:BEGIN -->` ... `<!-- AUTO:END -->`) in `docs/ARCHITECTURE.md`.
  2. If the change adds/removes modules, alters data flow, changes ports, permission modes, or security boundaries, also update the narrative sections and Mermaid diagram in `docs/ARCHITECTURE.md`.
- Keep `docs/ARCHITECTURE.md` accurate and in sync before concluding any coding task.
