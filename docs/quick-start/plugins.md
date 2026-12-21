# Quick start — plugins

**In plain words:** a plugin adds your own tab to Sync Rate. The easiest way is to copy a template folder and rename it. Full steps: [Make your own plugin tab](../guide/07-plugins-and-ai.md).

Drop-in plugins live in [`plugins/`](../../plugins/). Each folder is one tab.

## Minimal path

1. Copy `plugins/notes-board` → `plugins/my-plugin`.
2. Edit `plugin.json` (`id`, `name`, `mount`, `viewId`, `graphKind`, `dataFile`).
3. Edit `src/plugin.ts` and `src/dashboard.tsx`.
4. `pnpm install` if you added a workspace package.
5. Restart sidecar + dashboard.
6. Check **Settings → Plugins** (OK vs Broken).

## Host rules

- Sidecar: export a `SyncRatePlugin` from `src/plugin.ts`.
- Dashboard: export a mount module from `src/dashboard.tsx`; use `PluginHost` only (do not import dashboard internals).

Full walkthrough: [Plugins and AI](../guide/07-plugins-and-ai.md) and [Building a plugin](../building-a-plugin.md).
