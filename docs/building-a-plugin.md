# Building a view plugin

**For beginners:** a plugin is an extra tab you add to Sync Rate. If you are new, start with the simple steps in [Make your own plugin tab](./guide/07-plugins-and-ai.md). This page is the technical guide for developers. The "Quick start (drop-in)" below is the short version; the legacy steps further down explain the older built-in style.

User-facing overview: [Plugins and using AI to code them](./guide/07-plugins-and-ai.md) · [Docs home](./README.md).

**Preferred path:** add a folder under [`plugins/`](../plugins/README.md). Sync Rate discovers `plugins/*/plugin.json` on sidecar startup and imports every `plugins/*/src/dashboard.tsx` in the dashboard. After you add a plugin, **restart** the sidecar and dashboard. Broken plugins appear under **Settings → Plugins**.

Templates you can copy:

- [`plugins/notes-board`](../plugins/notes-board) — sticky notes
- [`plugins/api-surface`](../plugins/api-surface) — endpoint list
- [`plugins/security-posture`](../plugins/security-posture) — findings by severity

The built-in **UI** tab remains special-cased in the sidecar (`srUiPlugin.ts`) and dashboard (`SrUiView.tsx`). New work should use `plugins/` instead of editing those files.

## How the pieces fit

```text
plugins/<id>/plugin.json + src/plugin.ts
        │
        ▼
 sidecar loadDropInPlugins() ──► PluginRegistry (ok | broken)
        │                              │
        │                              ▼
        │                       GET /api/plugins → Settings
        │
plugins/<id>/src/dashboard.tsx
        │
        ▼
 dashboard import.meta.glob → PLUGIN_MOUNTS[mount] → tab
        │
 .sync-rate/<dataFile>.json → refreshGraphs → store.pluginDocs[graphKind]
```

## Quick start (drop-in)

1. Copy `plugins/notes-board` to `plugins/my-plugin`.
2. Edit `plugin.json` (`id`, `name`, `mount`, `viewId`, `graphKind`, `dataFile`).
3. Edit `src/plugin.ts` and `src/dashboard.tsx` to match.
4. Run `pnpm install` if you added a new workspace package.
5. Restart sidecar + dashboard. Check **Settings → Plugins** for OK / Broken.

---

## Legacy in-app registration (UI tab style)

The rest of this guide describes the older “register inside the sidecar package” flow used by the built-in UI tab. Prefer `plugins/` for new plugins.

### Files you would touch (legacy)

| Step | Package | File | What you add |
|---|---|---|---|
| 1 | sidecar | `src/srNotesPlugin.ts` (new) | The plugin and its view |
| 1 | sidecar | `src/server.ts` | `plugins.register(notesPlugin)` |
| 2 | dashboard | `src/components/SrNotesView.tsx` (new) | The tab's component |
| 2 | dashboard | `src/pluginMounts.ts` | Built-in mounts only; drop-ins are globbed |
| 2 | dashboard | `src/syncRateStore.ts` | Store / loading if needed |
| 3 | schema | `src/maps.ts` | The data type and a reader |
| 4 | graph-store | `src/index.ts` | A `GraphKind` and a line in `importDataDir` |
| 4 | plugin-sdk | `src/index.ts` | A `PluginGraphKind` value |
| 5 | sidecar | `src/srSyncPhases.ts`, `src/srSyncJobs.ts` | The agent phase and its publish step |
| 5 | dashboard | Sync up UI | The phase checkbox |
| 6 | schema, sidecar | changes | Tracked edits (optional) |

## Step 1: Announce the tab from the sidecar

Create `packages/sidecar/src/srNotesPlugin.ts`. Copy the shape of `srUiPlugin.ts`:

```ts
/**
 * Built-in plugin: the Notes board. Shows notes about the project
 * (notes.json) as cards that can be moved and edited.
 */
import type { SyncRatePlugin } from "@sync-rate/plugin-sdk";

export const notesPlugin: SyncRatePlugin = {
  id: "sync-rate.notes-board",
  name: "Notes board",
  version: "0.1.0",
  contributeViews: () => [
    {
      id: "notes",
      label: "Notes",
      description: "Sticky notes about the project.",
      icon: "sticky-note",
      primary: true,
      mount: "notes-board",
    },
  ],
};
```

What the fields mean:

- `id` on the plugin must be unique. `register()` throws if two plugins share one.
- `primary: true` puts the tab in the top bar. Without it the view is registered but hidden.
- `mount` is the id the dashboard looks up in `PLUGIN_MOUNTS`. If the dashboard does not know it, the tab is skipped.
- `label` and `description` become the tab text and its tooltip.

Register it in `packages/sidecar/src/server.ts`, next to the UI plugin:

```ts
import { notesPlugin } from "./srNotesPlugin.js";
// ...
plugins.register(uiCanvasPlugin);
plugins.register(notesPlugin);
```

Check it. The sidecar restarts by itself under `pnpm --filter @sync-rate/sidecar dev`. Then:

```bash
node --input-type=module -e '
const r = await fetch("http://127.0.0.1:8787/api/plugins", { headers: { "x-sync-rate-token": "dev-token" } });
console.log((await r.json()).views);'
```

You should see your view next to the `ui` view.

Plugins can also offer `contributeLayouts` (node positions for a map) and `contributeNodes` (labels and colors for new node types). The dashboard does not use those yet; views are the supported path today.

## Step 2: Draw the tab in the dashboard

Add the view id to `ViewMode` in `packages/dashboard/src/syncRateStore.ts`:

```ts
export type ViewMode = "code-map" | "flows" | "architecture" | "feature-trace" | "ui" | "notes" | "sync" | "agent" | "settings";
```

Create `packages/dashboard/src/components/SrNotesView.tsx`. Start small; read from the store and show an empty state when there is nothing yet:

```tsx
import { useSyncRateStore } from "../syncRateStore";

/** Notes board: one card per note. */
export default function SrNotesView() {
  const notes = useSyncRateStore((s) => s.notes);
  if (!notes || notes.notes.length === 0) {
    return <div className="h-full flex items-center justify-center text-sm text-text-muted">No notes yet. Run Sync up with Notes ticked.</div>;
  }
  return (
    <div className="h-full overflow-auto p-4 grid gap-3 md:grid-cols-3">
      {notes.notes.map((note) => (
        <div key={note.id} className="rounded-xl border border-border-subtle bg-panel p-3">
          <h3 className="font-heading text-sm font-semibold">{note.title}</h3>
          <p className="text-xs text-text-secondary mt-1">{note.text}</p>
        </div>
      ))}
    </div>
  );
}
```

Mount it in `packages/dashboard/src/SyncRateShell.tsx`:

```ts
import SrNotesView from "./components/SrNotesView";

const PLUGIN_MOUNTS: Record<string, { view: ViewMode; component: ComponentType }> = {
  "ui-canvas": { view: "ui", component: SrUiView },
  "notes-board": { view: "notes", component: SrNotesView },
};
```

The shell does the rest: `refreshPlugins()` fetches `/api/plugins` when the dashboard starts, and every `primary` view with a known mount gets a tab between the map tabs and Sync up.

UI tips that keep the tab consistent with the others:

- Use the theme classes (`bg-panel`, `border-border-subtle`, `text-text-secondary`, `text-accent`), not fixed colors, so every theme works.
- Use `btn` and `btnAccent` from `SrTraceBits.tsx` for buttons.
- To jump to code, call `openCodePreview(file, line)` from the store. To show something on the Code Map, call `focusItem("code-map", nodeId)`.
- If your tab should use the resizable right pane, add its view id to `PANE_VIEWS` in `SyncRateShell.tsx` and give the pane a component for it.

## Step 3: Define the data file

If your tab needs its own data, describe it in `packages/schema/src/maps.ts`, next to `UiCanvasDoc`:

```ts
export interface NoteItem {
  id: string;
  title: string;
  text: string;
  file?: string;
  line?: number;
}

/** Notes about the project (notes.json). */
export interface NotesDoc {
  version: string;
  kind: "notes";
  projectName: string;
  notes: NoteItem[];
}
```

Write a forgiving reader. Agents and older files leave fields out, so fill in defaults and drop items that cannot be used instead of throwing. Follow `readUiCanvas`:

```ts
export function readNotes(raw: unknown): NotesDoc | null {
  const data = rec(raw);
  if (!data || !Array.isArray(data.notes)) return null;
  const notes: NoteItem[] = [];
  for (const item of list(data.notes)) {
    const row = rec(item);
    const id = row ? str(row.id) : "";
    if (!row || !id) continue;
    notes.push({
      id,
      title: str(row.title) || id,
      text: str(row.text),
      ...(str(row.file) ? { file: str(row.file) } : {}),
      ...(typeof row.line === "number" ? { line: row.line } : {}),
    });
  }
  return { version: str(data.version) || "1.0.0", kind: "notes", projectName: projectName(data), notes };
}
```

`rec`, `list`, `str`, and `projectName` are helpers already in `maps.ts`. The file is exported as `@sync-rate/schema/maps`, so the sidecar and the dashboard both import the same reader. Rebuild the schema after changing it:

```bash
pnpm --filter @sync-rate/schema build
```

Add a test next to the existing schema tests that feeds the reader a messy object and checks the result.

## Step 4: Store and load the data

**Graph store.** Add the kind in `packages/graph-store/src/index.ts`, and map the file name so opening a project loads it:

```ts
export type GraphKind = "knowledge" | "domain" | "architecture" | "feature-trace" | "ui" | "dataflow" | "notes";

// inside importDataDir()
["ui-canvas.json", "ui"],
["notes.json", "notes"],
```

**Plugin SDK.** Add the same kind to `PluginGraphKind` in `packages/plugin-sdk/src/index.ts` so plugins can receive it in `PluginContext.graphs`.

**Dashboard store.** In `packages/dashboard/src/syncRateStore.ts`, add the state and a setter, then load it in `refreshGraphs` the same way `ui` is loaded:

```ts
notes: NotesDoc | null;
setNotes: (doc: NotesDoc | null) => void;

// in the store body
notes: null,
setNotes: (notes) => set({ notes }),

// in refreshGraphs()
setNotes(readNotes(await loadOptional(projectId, "notes")));
```

`loadOptional` returns `null` when the project has no file of that kind yet, so the tab shows its empty state instead of an error.

Rebuild the packages you changed (`pnpm --filter @sync-rate/graph-store build`, `pnpm --filter @sync-rate/plugin-sdk build`). The sidecar's `tsx watch` picks up the new builds.

## Step 5: Let the agent write the file (optional)

Sync up runs the free code-first scan, then one agent phase per map. Each phase asks the agent to write one JSON file in `.sync-rate/agent-work/`; the sidecar validates it and publishes it.

In `packages/sidecar/src/srSyncPhases.ts`:

1. Add the id to `AgentPhaseId` and to `AGENT_PHASE_ORDER`. The order is the order phases run.
2. If the phase should **not** run in a plain Sync up (like the Guided tour), leave it out of `DEFAULT_AGENT_PHASES`. It then only runs when someone ticks it or asks for it by id.
3. Add a spec to `AGENT_PHASES`:

   ```ts
   notes: { id: "notes", label: "Notes", workFile: "notes.json", targetFile: "notes.json", kind: "notes" },
   ```

4. Add a `case "notes":` to `buildPhasePrompt`. Start with `${head}` so the agent reads the cheap code digest first. Give the exact output shape as one line of JSON, and end with the same rules the `ui` case uses: no questions, write only `${ctx.outPath}`, strict JSON.

In `packages/sidecar/src/srSyncJobs.ts`, add a branch to `publish()` before the generic graph branch:

```ts
if (phase === "notes") {
  const doc = readNotes(raw);
  if (!doc) throw new Error("notes need a notes list");
  fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  await this.store.putGraph(job.projectId, spec.kind, doc as unknown as Record<string, unknown>);
  this.markKind(job, spec.kind);
  return `${doc.notes.length} notes`;
}
```

`markKind` tells the dashboard's job poller that something new was published; it then calls `refreshGraphs`, and your tab updates while the job is still running. If the tab has tracked edits (step 6), also add the phase to `PHASE_VIEW` so edits are re-applied after the agent rewrites the file.

In the dashboard, add the id to `SyncPhaseId` in `src/lib/syncRateApi.ts`, and add a row to `AGENT_PHASES` in `src/components/SrSyncUpPanel.tsx` so it gets a checkbox.

To run only your phase (for example from a button in your tab):

```ts
setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["notes"] }));
```

## Step 6: Make the tab editable (optional)

Edits in Sync Rate are **tracked changes** in `.sync-rate/changes.json`. A user edit is written to the map right away with status `pending`; an agent proposal waits as `proposed` until it is accepted. Build mode later updates the code to match. Using this system gives your tab undo, green/red/orange highlights, the walkthrough, and Build for free.

In `packages/schema/src/changes.ts`:

1. Add the view to `ChangeView` and `CHANGE_VIEWS`.
2. Add `NotesDoc` to `ChangeTarget`.
3. In `listsOf`, return the editable lists: `case "notes": return [["note", arr("notes")]];`
4. In `summaryField`, say which field a summary edit writes (for notes, `"text"`).
5. If notes can be added, teach `insertItem` where a new item goes.

In `packages/sidecar/src/srChanges.ts`:

1. Add the view to `VIEW_FILES` (`{ file: "notes.json", kind: "notes" }`) and to `ITEM_KINDS` (`["note"]`).
2. Add a case to `emptyMap` that returns an empty `NotesDoc`, used when the first edit arrives before any file exists.

In the dashboard:

- Save an edit with `saveMapEdit({ view: "notes", nodeId: note.id, itemKind: "note", field: "text", value })`. For summaries you can drop in `<SrSummaryEditor view="notes" nodeId={note.id} itemKind="note" value={note.text} label={note.title} />`.
- Show agent proposals before they are accepted with `withProposals("notes", doc, changes)`.
- Color changed items with `changeMarks(changes, "notes")` and `markClass(toMark(mark))` from `lib/srMarks.ts`.
- Add the view's name to `VIEW_LABEL` in `SrBuildPanel.tsx` so Build mode can list its changes.

## Step 7: Test it

- **Schema:** a unit test for `readNotes` with missing fields and bad items.
- **Sidecar:** if you added a publish branch or change handling, a test like `srProject.test.ts` that writes a temp `.sync-rate/` folder and checks the result.
- **Dashboard:** a component test if the tab has logic beyond drawing (see `SrFeatureTrace.test.tsx`).
- **Type-check everything:** `npx tsc --noEmit -p packages/sidecar` and `npx tsc -b` in `packages/dashboard`.
- **By hand:** open a project, check the tab appears, run Sync up with only your phase ticked, and watch the tab fill in.

## Checklist

- [ ] Plugin file with a unique `id`, `primary: true`, and a `mount` id
- [ ] `plugins.register(...)` in `server.ts`
- [ ] `ViewMode` value, component, and `PLUGIN_MOUNTS` entry
- [ ] Data type and forgiving reader in `schema/src/maps.ts` (if the tab has data)
- [ ] `GraphKind`, `importDataDir` line, `PluginGraphKind`, and store loading (if the tab has data)
- [ ] Agent phase, prompt, publish branch, `SyncPhaseId`, and Sync up checkbox (if the agent writes it)
- [ ] Change view wiring in schema, sidecar, and dashboard (if the tab is editable)
- [ ] Tests and type-checks pass
