# Quick start — sidecar

**In plain words:** the sidecar is the helper program that runs on your computer. You start it in a terminal and leave it running while you use Sync Rate.

The **sidecar** (`@sync-rate/sidecar`) is the local Node HTTP API.

It handles:

- Access token auth
- Open / create project
- Graph load/save (DuckDB + `.sync-rate/` files)
- Sync jobs and Build tasks
- Agent settings and runs
- Plugin discovery (`plugins/*/plugin.json`)

## Dev

```bash
export SYNC_RATE_ACCESS_TOKEN=dev-token
pnpm --filter @sync-rate/sidecar dev
```

Listens on localhost. The dashboard talks to it through `/api`.

## Config tips

| Topic | Tip |
|---|---|
| Token | Same value in sidecar env and the UI (`?token=` or gate). Persisted under `~/.config/sync-rate/` when appropriate. |
| Graphs DB | DuckDB at `~/.config/sync-rate/graphs.duckdb` |
| Project maps | Written under `<project>/.sync-rate/` |

After adding a plugin, **restart** the sidecar (and dashboard) so it reloads.
