# 7. Make your own plugin tab (and use AI to help)

**In plain words:** a **plugin** is an extra tab that you add to Sync Rate yourself. It can show your own notes, lists, or reports, using the maps and data Sync Rate already has in its database. You do not need to change Sync Rate itself; you just add a folder.

The advanced details are further down and in [Building a plugin](../building-a-plugin.md).

## Before you start

- [ ] Sync Rate is installed ([Install](./01-install.md)).
- [ ] A terminal open in the `Sync-Rate` folder.
- [ ] A text editor.
- [ ] *Optional:* an AI coding agent to write the code for you.

## Simple steps: copy a template

### Step 1. Copy a template plugin

```bash
cp -r plugins/notes-board plugins/my-board
```

**You should see:** a new folder `plugins/my-board` with `plugin.json`, `package.json`, and a `src/` folder.

### Step 2. Give it new names

Open `plugins/my-board/plugin.json` and change these so they are different from every other plugin:

| Field | Example for the new plugin |
|---|---|
| `id` | `sync-rate.my-board` |
| `name` | `My board` |
| `mount` | `my-board` |
| `viewId` | `my-board` |
| `graphKind` | `my-board` |
| `dataFile` | `my-board.json` |

Also change the package `name` in `plugins/my-board/package.json`, for example to `@sync-rate/plugin-my-board`.

### Step 3. Install and restart

```bash
pnpm install
```

Then stop the sidecar and the dashboard (Ctrl+C in each terminal) and start them again.

**You should see:** the sidecar start normally.

### Step 4. Check the plugin loaded

Open a project and click **Settings**. Scroll to **Plugins**.

**You should see:** your plugin listed as OK. If it says Broken, the message tells you what is wrong.

### Step 5. Open your new tab

**You should see:** a new tab in the top bar with your plugin's name.

## How a plugin reads Sync Rate's data

The tab's React component gets a `host` object. Use it to read and save data:

| `host` tool | What it gives you |
|---|---|
| `host.doc` | Your plugin's own saved data |
| `host.onSave(doc)` | Saves your plugin's data to the database and `.sync-rate/<dataFile>` |
| `host.getGraph(kind)` | Loads a map, such as the Code Map, Flows, or Feature Trace |
| `host.queryNodes(...)`, `host.queryEdges(...)` | Searches nodes and edges in the DuckDB database |
| `host.readFile(relPath)` | Reads a source file in the project |

The bundled `plugins/language-map` is an example that builds its **Languages** tab from the Code Map and Architecture.

## Use AI to build a plugin

You can use Sync Rate's own Agent, or any coding agent, to write the plugin. A good prompt looks like this:

> Copy `plugins/notes-board` to `plugins/my-board`.  
> Change `plugin.json` so `id`, `name`, `mount`, `viewId`, `graphKind`, and `dataFile` are unique.  
> Update `src/plugin.ts` and `src/dashboard.tsx` to show \<describe your board\>.  
> Use only `PluginHost` in the dashboard (doc, onSave, getGraph, queryNodes, readFile).  
> Add an agent Sync up phase that writes `.sync-rate/<dataFile>.json`.  
> Do not edit Sync Rate core packages unless required.

Then:

1. Let the agent propose or edit files under `plugins/my-board`.
2. Run `pnpm install` if `package.json` is new.
3. Restart the sidecar and dashboard.
4. Open **Settings → Plugins** and fix anything marked Broken.
5. Open your new tab. Run **Sync up** if you added a phase.

## If something goes wrong

| Problem | What to try |
|---|---|
| The new tab does not appear | Restart **both** the sidecar and the dashboard. Check that the plugin is on in **Settings → Plugins**. |
| The plugin is marked Broken | Read the error in **Settings → Plugins**. Often an `id`, `mount`, or `viewId` clashes with another plugin, or a file has a typo. |
| Errors about a missing package | Run `pnpm install` in the `Sync-Rate` folder. |

---

# Advanced details

Plugins add **tabs** and optional **Sync up phases** without forking Sync Rate core. Prefer a new folder under [`plugins/`](../../plugins/).

## What a plugin is

```text
plugins/<id>/
  plugin.json       # id, name, mount, viewId, data file, sync phase
  src/plugin.ts     # SyncRatePlugin for the sidecar
  src/dashboard.tsx # React tab (PluginHost)
  src/agent.ts      # optional Sync up prompt + normalize
```

Templates: `notes-board`, `api-surface`, `security-posture`, `language-map`.

After you add or edit a plugin: **restart sidecar and dashboard**, then check **Settings → Plugins**.

## How loading works

1. Sidecar reads each `plugin.json`, imports `entry`, registers views and sync handlers.
2. Dashboard globs every `plugins/*/src/dashboard.tsx` into mount slots.
3. Project data for `graphKind` / `dataFile` loads with other maps.
4. Sync up can run a **skeleton** or **agent** phase for that plugin.

Details: [plugins/README.md](../../plugins/README.md) and [Building a plugin](../building-a-plugin.md).

## Using AI to build a plugin

You can use Sync Rate’s own Agent (or any coding agent) to write a plugin. A good prompt looks like this:

> Copy `plugins/notes-board` to `plugins/my-board`.  
> Change `plugin.json` so `id`, `name`, `mount`, `viewId`, `graphKind`, and `dataFile` are unique.  
> Update `src/plugin.ts` and `src/dashboard.tsx` to show \<describe your board\>.  
> Use only `PluginHost` in the dashboard (doc, onSave, getGraph, queryNodes, readFile).  
> Add an agent Sync up phase that writes `.sync-rate/<dataFile>.json`.  
> Do not edit Sync Rate core packages unless required.

Then:

1. Let the agent propose/edit files under `plugins/my-board`.
2. Run `pnpm install` if `package.json` is new.
3. Restart sidecar + dashboard.
4. Open **Settings → Plugins** — fix anything marked Broken.
5. Open your new tab; run Sync up if you added a phase.

## Rules of thumb

- **Do** keep logic inside the plugin folder.  
- **Do** use `PluginHost` for data and queries.  
- **Don’t** import dashboard internals from a drop-in.  
- **Don’t** remove or block [support ads](../../README.md#supporting-sync-rate) in forks meant for normal users — they fund ongoing Sync Rate work.

You are done with the full guide. For short system cheatsheets, see [Quick start](../quick-start/).
