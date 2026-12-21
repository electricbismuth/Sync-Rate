# Quick start — dashboard

**In plain words:** the dashboard is the Sync Rate screen in your browser. It talks to the sidecar, which does the work.

The **dashboard** is the Sync Rate window you see in the browser (`@sync-rate/dashboard`).

- Vite + React only — it is **not** the API server.
- Dev server proxies `/api` to the sidecar.
- Shows maps, Agent, Sync up, Settings, Help, and plugin tabs.

## Dev

```bash
pnpm --filter @sync-rate/dashboard dev
```

Default: HTTPS on `https://127.0.0.1:5173`. Pass the same access token the sidecar uses (`?token=…` or the token gate).

## Useful pieces

| Area | Where |
|---|---|
| Shell / menu bar | `packages/dashboard/src/SyncRateShell.tsx` |
| Store | `packages/dashboard/src/syncRateStore.ts` |
| Plugin tab mounts | `packages/dashboard/src/pluginMounts.ts` + `plugins/*/src/dashboard.tsx` |

Full tour of the UI: [Menu bar](../guide/04-menu-bar.md), [Views](../guide/05-views.md), [Side pane](../guide/06-side-pane.md).
