<p align="center">
  <img src="./docs/images/sync-rate-hero-512.jpg" alt="Sync Rate: a glowing brain in front of binary code" width="320">
</p>

# Sync Rate

**You bring the vision. The AI agent does the building. Sync Rate keeps both of you in sync.**

Sync Rate bridges the gap between raw AI speed and engineering precision for software developers and vibe coders who refuse to leave architecture to guesswork. Instead of firing off vague prompts and untangling drifted implementations, Sync Rate establishes a shared source of truth between you and your AI before a single line of production code is committed. By structuring features, system architecture, user flows, and UI layouts upfront, it turns intent into a verified, mutually understood blueprint—eliminating miscommunication while keeping momentum high.

With both human and AI locked onto the exact same plan, execution accelerates without sacrificing craft or control. Every prompt builds on explicit constraints rather than fragile assumptions, cutting down rewrites, edge-case surprises, and context rot across complex builds. Whether you’re shipping a weekend prototype or scaling a multi-service app, Sync Rate gives you the speed of AI-assisted development with the clarity of disciplined software design.

It runs entirely on your machine as a local app: maps for **features**, **architecture**, **UI**, and **user flows**, plus an agent that builds from that shared picture.

<p align="center">
  <img src="./docs/images/sync-rate-demo.gif" alt="Sync Rate demo: a 30-second tour of the maps and the agent" width="800">
</p>

## Why Sync Rate

Building a simple program with AI is easy. You describe it, the agent writes it, and it mostly works. Building a **complex product exactly the way you pictured it** is hard—unless you and the agent agree on the plan first.

Sync Rate turns what is in your head into **maps** you can see, check, and change:

- **Features you want:** what the app should do, and which code makes each thing happen.
- **The framework it is supposed to have:** how the parts of the system fit together.
- **The front end, fine-tuned:** how each screen should look and feel.
- **Its natural user flow:** the steps someone takes to get something done.

Once the maps match your vision, the agent builds from them, so the result lands much closer to what you had in mind.

## Start from an existing project or from scratch

It does not matter where you begin. Sync Rate works both ways:

- **You already have a project.** Point Sync Rate at the folder. If it has no maps yet, press **Sync up**. The code-first scan reads your code and builds the Code Map (no AI tokens), and you can add agent maps such as Feature Trace, Flows, Architecture and UI. Once the maps are there, **Open** loads them.
- **You are starting from scratch.** Press **Create a new project**, give it a folder name and pick where it should live. Sync Rate makes the folder and opens **Agent → Build** with the prompt: *"What program would you like to create? Describe it below."* Describe your program. The agent proposes map pieces for Architecture, Feature Trace, Flows, Code Map and UI. Accept the ones you like, then press **Build code** so the agent writes the project.

Either way, you end up with the same maps, and you and the agent build from the same picture.

## The views

Open any project and the tab bar lets you switch between these views. The screenshots below use a small **tower defense** game as the example; the red circles mark the important parts. See the full [screenshot walkthrough](./docs/guide/walkthrough.md).

### Feature Trace: everything the app is supposed to do

![Feature Trace with a feature opened and touchpoints selected](./docs/images/06-expand-select.png)

Feature Trace lays out **all the things the app is supposed to do and what it has**. Each card is one feature, such as *Place a defender* or *Defeat the raid boss*. Open a card to see its **touchpoints**, the screens, commands, or jobs where that feature starts, and the **steps** behind them.

- A **Coverage** badge and gap markers show what is missing, so you can spot features the code does not fully back up yet.
- Search and kind filters (UI, CLI, Job, Storage) help you find what you are looking for fast.
- Tick features or touchpoints and press **Focus** to see just that selection as an ordered trace, from where it starts to the code that runs.

**Lineage tracing.** From a function in the trace, press **Lineage** to see where its values come from and where they go: parameters, variables, return values, and the functions that decide or set them. This is great for understanding **how something works** and **which parts of the code contribute to its end state**. Lineage uses the data-flow graph that the code-first scan writes.

![Focus view of a selected trace](./docs/images/07-focus.png)

### Flows: the steps to get a feature done

![Flows view](./docs/images/12-flows.png)

Flows is great for showing the **steps or process to accomplish a task or feature**. It is a tree of **domains** (areas of the app), the **flows** inside each one, and each flow's **steps in order**. You can open a domain to see its flows, then a flow to see its steps, and click any step to see its details. This makes the natural path through your product clear to you and to the agent.

### UI: how the front end should look and feel

The UI tab is a **canvas of your screens**. It is great for a visual understanding of how the designer, or you, envisioned the front end is supposed to look and feel. Each page is drawn with its elements (buttons, inputs, text, shapes), and each page and element can carry a **purpose** note and links to the code behind it.

You can fine-tune it yourself: click a page or element to edit its name, text, and purpose, and use the **draw tools** to add shapes and widgets. Changes you make are tracked, so they can be reviewed and built like any other change (see [Propose, review, then build](#propose-review-then-build)).

### Code Map: where every call and relationship lives

![Code Map](./docs/images/10-code-map.png)

Code Map is great for seeing **where all the calls and relationships are** between **functions, classes, methods, files, and variables**. It is built by the **code-first scan**, which is deterministic and uses **no AI tokens**.

- Open groups level by level with **+**, or use **Expand next level** and **Collapse all**.
- Show or hide node kinds, and search for any file, class, or function.
- Switch layouts (left-right, top-down, dendrogram, alluvial) and zoom to explore.

### Architecture: how the framework fits together

![Architecture view](./docs/images/11-architecture.png)

Architecture is "a picture of the programs, where they run, and what they send each other." The agent writes it after the code-first scan. You can view it as:

- a **diagram** of zones with the building blocks inside them,
- a **table** of connections (From, To, What, How),
- **Mermaid** text you can copy.

It also lists a main flow and anything still unknown, with hints on where to look. This is the view that helps you and the agent agree on the structure the product is supposed to have.

### Agent: Ask and Build

![Ask chat with a trace loaded as context](./docs/images/09-ask-chat.png)

The Agent tab has two modes:

- **Ask** is read-only. Ask questions about your project and the agent can read the code and **use the Code Map as a graph query**: it picks the nodes that best answer your question and shows them live on the Code Map as a query chip you can reopen later. Its answers also link to mapped nodes and to source lines. You can even send a Feature Trace selection straight into Ask, so the question arrives with that trace as context.
- **Build** is where changes are proposed, reviewed, and then built (next section).

## Propose, review, then build

Sync Rate is built so that changes are **shown on the maps and reviewed before code development starts**.

1. **Propose.** In Build mode, describe a change, for example *"add a settings page with a dark mode switch."* The agent marks the change up **on the maps** instead of editing code: green is added, red is removed, orange is changed. Choose **Plan** for a deeper blueprint across several maps, or **Quick** for a small, focused proposal.
2. **Edit yourself.** You can also change the maps directly, such as drawing on the UI canvas or editing a page's purpose. Your edits show up on the map right away and are tracked as changes waiting for build.
3. **Review.** Agent proposals stay **proposed** until you decide. Go through them with the **Walkthrough**, then **Accept** or **Reject** each one, or all of them.
4. **Build.** Only after that, press **Build code**. The agent updates the source to match the accepted and edited maps.

A changes button in the top bar (for example *"11 proposed · 5 waiting for build"*) opens Build mode so you can review at any time. Map changes are cheap to look at and easy to fix; code is not. Reviewing on the maps first means the agent builds what you agreed to.

## Voice modes

The Agent pane has an audio bar with two voice modes:

- **Playback:** the agent's replies are read out loud. The microphone stays off.
- **Speech dialog (Mic on):** you speak to the agent, it answers, and its reply is spoken back. The microphone is muted while the agent talks, so it does not hear itself. Speech input needs Chrome or Edge.

You can pick the voice engine (browser speech, or the local Kokoro model with a GPU recommended), voice, and speed in Settings.

## Supported agents

Sync Rate drives AI coding agent CLIs that you install and sign in to yourself. Pick one in **Settings**.

| Agent | CLI | Models you can pick in Settings |
|---|---|---|
| **Cursor CLI** (default) | `agent` / `cursor-agent` | Auto |
| **Claude (Claude Code CLI)** | `claude` | Default, Sonnet, Opus, Haiku |
| **ChatGPT (Codex CLI)** | `codex` | Default, gpt-5.3-codex, gpt-5.2 |
| **Antigravity CLI** | `agy` | Default |

Ask mode is always read-only. For Sync up and Build you can set the agent's access to Read, Write, or Full.

## Your own plugins: custom tabs

You can build your **own plugin that adds your own tab**, using information from the Sync Rate database. Add a folder under [`plugins/`](./plugins/) and Sync Rate picks it up on startup; you do not need to edit Sync Rate's core.

```text
plugins/<your-plugin>/
  plugin.json        # id, name, version, entry, mount, viewId, graphKind, dataFile
  src/plugin.ts      # SyncRatePlugin: tab metadata + optional Sync up phase
  src/dashboard.tsx  # React tab that receives { host }
```

The dashboard tab gets a `host` object with tools to read the project's data:

- `host.getGraph(kind)` loads any map (Code Map, Flows, Architecture, Feature Trace, UI, data flow).
- `host.queryNodes(...)` / `host.queryEdges(...)` query nodes and edges in DuckDB.
- `host.readFile(relPath)` reads a project source file.
- `host.doc` and `host.onSave(doc)` read and save your plugin's own data.

For example, the bundled [`plugins/language-map`](./plugins/language-map) builds its Languages tab from a live query over the Code Map and Architecture. Copy it or another template (`notes-board`, `api-surface`, `security-posture`), change the ids, and restart the sidecar and dashboard. Bundled plugins start **off**; turn them on in **Settings → Plugins**.

- [Building a plugin](./docs/building-a-plugin.md): technical walkthrough
- [Plugins and using AI to code them](./docs/guide/07-plugins-and-ai.md)
- [plugins/README.md](./plugins/README.md): layout and `PluginHost` contract

## Documentation

| Start here | Link |
|---|---|
| Docs home | [docs/](./docs/) |
| Quick start (all main systems) | [docs/quick-start/](./docs/quick-start/) |
| Full guide (install → plugins) | [docs/guide/](./docs/guide/) |
| Screenshot walkthrough | [docs/guide/walkthrough.md](./docs/guide/walkthrough.md) |
| Building a plugin | [docs/building-a-plugin.md](./docs/building-a-plugin.md) |
| Tutorial videos | [YouTube — Electric Bismuth](https://www.youtube.com/playlist?list=PLHZt4fuwlAxE) |

## Stack

| Piece | Role |
|---|---|
| **Vite + React** | Dashboard UI only (dev server + bundler) |
| **Node sidecar** | HTTP API, agents, sync jobs, plugin registry |
| **DuckDB** | Graph store (`~/.config/sync-rate/graphs.duckdb`) |
| **TypeScript analyzer** | Code-first inventory + Code Map (no agent tokens) |

Vite is **not** an API server. There is no Vite middleware. The dashboard proxies `/api` to the sidecar.

## Packages

- `@sync-rate/dashboard` — React UI
- `@sync-rate/sidecar` — API
- `@sync-rate/graph-store` — DuckDB persistence
- `@sync-rate/analyzer` — deterministic sync
- `@sync-rate/schema` — graph types / validation / search
- `@sync-rate/plugin-sdk` — layouts, views, node types, plugin host helpers

## Sync strategy

1. **Code-first** — inventory + Code Map via the analyzer (cheap, deterministic). Writes `.sync-rate/` in the project.
2. **Agent** — Flows, Feature Trace, Architecture, summaries when judgment helps.

### Code Map scanner (experimental)

On **Sync up** (and the home Sync up picker), choose **Code scan**: Sync Rate scanner (default) or Tree-sitter. The choice is remembered in the browser.

You can still force Tree-sitter from the environment (used when the UI does not send a scanner):

```bash
export SYNC_RATE_SCANNER=tree-sitter
```

Tree-sitter covers JS/TS, Python, Go, Rust, Java, Ruby, and C#. Lua (and other languages / parse misses) use the Sync Rate scanner.

## Run

Needs **Node.js 22+** and **pnpm** (pnpm is separate — install it with `npm install -g pnpm` after Node). If Node is missing or too old, or pnpm is missing, set up nvm → Node 22 → pnpm — see [Install and first run](./docs/guide/01-install.md#install-nvm-node-22-and-pnpm-recommended-if-tools-are-missing-or-node-is-too-old).

```bash
cd Sync-Rate
pnpm install
pnpm approve-builds   # select duckdb, sharp, and esbuild
pnpm --filter @sync-rate/schema build
pnpm --filter @sync-rate/plugin-sdk build
pnpm --filter @sync-rate/analyzer build
pnpm --filter @sync-rate/graph-store build
pnpm --filter @sync-rate/sidecar build

# Terminal 1 — API
export SYNC_RATE_ACCESS_TOKEN=dev-token
pnpm --filter @sync-rate/sidecar dev

# Terminal 2 — UI
pnpm --filter @sync-rate/dashboard dev
```

Open `https://127.0.0.1:5173/?token=dev-token` (dev server uses HTTPS so WebGPU / Kokoro GPU works on localhost and LAN). Accept the one-time self-signed certificate warning in the browser. To force plain HTTP instead: `SYNC_RATE_DASHBOARD_HTTP=1 pnpm --filter @sync-rate/dashboard dev`.

Step-by-step: [docs/guide/01-install.md](./docs/guide/01-install.md).

## Plugin API

Implement `SyncRatePlugin` from `@sync-rate/plugin-sdk` and drop a folder under [`plugins/`](./plugins/). Sync Rate discovers `plugins/*/plugin.json` on sidecar startup. `GET /api/plugins` returns the registry snapshot.

- [docs/guide/07-plugins-and-ai.md](./docs/guide/07-plugins-and-ai.md) — using AI to scaffold your own plugin  
- [docs/building-a-plugin.md](./docs/building-a-plugin.md) — technical walkthrough  
- [plugins/README.md](./plugins/README.md) — layout and `PluginHost` contract  

## File naming

Prefer Sync Rate names (`Sr…`, `syncRate…`, `graphSchema.ts`). Generic entry files (`index.html`, `main.tsx`, `types.ts`) are fine.

## Supporting Sync Rate

Sync Rate is made by **Electric Bismuth** and shared so people can plan and build with maps and agents on their own machines.

Going forward, the app may **display ads** (and related support prompts) to help fund the developer. That support pays for **future development and features** of Sync Rate — new maps, better agents, plugins, docs, and videos.

**Please do not remove the ads** from Sync Rate builds that others use. Stripping them cuts the funding that keeps the project moving. If you fork for private experiments, keep ads in anything you redistribute so the work can continue.

Thank you for helping Sync Rate grow.

© Electric Bismuth. See also the [project README on GitHub](https://github.com/electricbismuth/Sync-Rate#readme) and [Help](./docs/) in the app menu.

## Beta notice

Sync Rate is **beta software**. Features can change, break, or disappear as we keep improving it. You may hit errors, incomplete maps, agent failures, data loss in project maps, or other bugs. Please bear with us while we make it better.

**AS IS — no warranty, no support guarantee.** Sync Rate is provided **"AS IS"**, without warranty of any kind, express or implied. That includes (but is not limited to) warranties of merchantability, fitness for a particular purpose, and noninfringement. We do **not** promise that Sync Rate will work for your project, that maps or agent output will be correct or complete, that data will be preserved, or that the software will be available, secure, or free of defects.

**Use at your own risk.** You are responsible for backing up your projects and for reviewing anything the agent proposes or builds before you rely on it. To the fullest extent allowed by law, the authors and copyright holders are **not liable** for any claim, damages, or other liability arising from Sync Rate or from using it—including lost work, bad code, downtime, or other losses—whether in contract, tort, or otherwise.

There is **no obligation** to provide support, fixes, updates, or a response to issues. Help docs, videos, and community posts are offered as a courtesy when available. Full legal terms are in the project [License](./License).
