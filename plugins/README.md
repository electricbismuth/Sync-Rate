# Sync Rate plugins

Drop-in plugins live in this folder. Each plugin is its own directory. After you add or change a plugin, **stop and restart** the Sync Rate sidecar and dashboard so they reload.

A new plugin should work **without editing Sync Rate core** — only add a folder here and restart.

Bundled plugins (`notes-board`, `api-surface`, `security-posture`, `language-map`) are **off by default**. Turn them on in **Settings → Plugins**.

## Layout

```text
plugins/
  <plugin-id>/
    plugin.json          # required manifest
    package.json
    src/
      plugin.ts          # SyncRatePlugin (views + syncPhaseHandlers)
      dashboard.tsx      # React tab — receives { host: PluginHost }
      agent.ts           # optional: agent prompt + normalize for Sync Up
      types.ts           # optional document types
```

## plugin.json

| Field | Required | Meaning |
|-------|----------|---------|
| `id` | yes | Unique plugin id (e.g. `sync-rate.notes-board`) |
| `name` | yes | Display name in Settings → Plugins |
| `version` | yes | Semver string |
| `entry` | yes | Sidecar module, usually `./src/plugin.ts` |
| `dashboard` | no | Dashboard module path (docs; Vite globs `src/dashboard.tsx`) |
| `mount` | yes | Mount id the dashboard looks up |
| `viewId` | yes | Tab id in the view switcher |
| `graphKind` | no | DuckDB / `/api/graphs` kind for this plugin’s data |
| `dataFile` | no | File under `.sync-rate/` (e.g. `notes.json`) |
| `syncPhase` | no | `{ id, label, hint, mode? }` — `mode`: `skeleton` or `agent` |

## Host contract

### Sidecar (`plugin.ts`)

Export a `SyncRatePlugin` with:

- `contributeViews` — tab metadata (`mount` must match `plugin.json`)
- `syncPhaseHandlers` (when `syncPhase` is set):
  - `mode: "skeleton" | "agent"`
  - `buildSkeleton(projectName)` — starter JSON
  - For agent: `buildAgentPrompt(ctx)` and `normalizeAgentDoc(raw, projectName)`

Use `pluginAgentSharedRules(outPath)` from `@sync-rate/plugin-sdk` in agent prompts.

### Dashboard (`dashboard.tsx`)

Default-export a module:

```ts
{
  mount, viewId, label, graphKind,
  readDoc(raw),
  Component({ host }: { host: PluginHost })
}
```

`PluginHost` gives you:

| Field | Purpose |
|-------|---------|
| `doc` | Parsed plugin document (via `readDoc`) |
| `onSave(doc)` | Persist to DuckDB + `.sync-rate/<dataFile>` |
| `projectPath` / `projectId` | Open project |
| `getGraph(kind)` | Load any graph kind |
| `queryNodes` / `queryEdges` | DuckDB node/edge queries |
| `readFile(relPath)` | Read a project source file (path + size limited) |

Do not import Sync Rate dashboard internals — use `host` only.

## How loading works

1. **Sidecar** scans each plugin folder’s `plugin.json`, imports `entry`, registers the plugin (including Sync Up handlers).
2. **Dashboard** eagerly imports every `src/dashboard.tsx` and mounts the tab when the sidecar lists that view.
3. Project data for `graphKind` / `dataFile` loads with other maps when you open a project.
4. **Sync Up → Plugin phases**: skeleton writes starter JSON; agent runs the plugin’s prompt/normalize.
5. **Settings → Plugins** On/Off hides the tab and Sync Up phase.

## Templates

| Folder | Tab | Data file | Sync Up |
|--------|-----|-----------|---------|
| `notes-board` | Notes (add/edit/remove) | `notes.json` | skeleton |
| `api-surface` | API (edit + agent map) | `api-surface.json` | agent |
| `security-posture` | Security features + recommendations | `security-posture.json` | agent (no CVE) |
| `language-map` | Languages (Code Map query × Architecture) | `language-map.json` | live query (no Sync Up) |

Copy one of these folders to start a new plugin, change `id` / `mount` / `viewId` / handlers, then restart.

## Built-in exception

The **UI** tab remains a built-in plugin inside the sidecar (`srUiPlugin.ts`) and dashboard (`SrUiView.tsx`). New plugins should use this `plugins/` folder instead.
