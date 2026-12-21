# Sync Rate code comments

Collected from project source only (packages/*/src and dashboard config).
Installed packages (node_modules) and build output (dist) are not included.

Files with comments: 28
Comments: 87

## packages/analyzer/src/code-first-sync.ts

- line 31
    *
     * Code-first sync: inventory + structural Code Map with zero agent tokens.
     * Returns which agent-capable jobs should run next (Flows, Feature Trace, …).
     

## packages/analyzer/src/inventory.ts

- line 46
    * Deterministic product inventory — no agent tokens. 

## packages/analyzer/src/static-code-map.ts

- line 61
    *
     * Build a structural Code Map from the filesystem + import regexes.
     * No LLM — agent later enriches Flows / Feature Trace.
     

## packages/dashboard/src/components/SrAgentPanel.tsx

- line 1
    *
     * Agent workspace panel — Sync Rate talks to CLIs through the sidecar.
     * Full streaming turns land here as the sidecar agent routes expand.
     

## packages/dashboard/src/components/SrCodeMapView.tsx

- line 16
    * Lean Code Map — structural files/layers from the knowledge graph. 

## packages/dashboard/src/components/SrFlowsView.tsx

- line 9
    * Flows view — domain / journey graph when present. 

## packages/dashboard/src/components/SrStartup.tsx

- line 40
    * Starts a full Sync up job and opens the project as soon as the code-first scan lands. 

## packages/dashboard/src/components/SrSyncUpPanel.tsx

- line 41
    * Sync up: code-first scan always runs first, then the selected agent phases. 

## packages/dashboard/src/components/SrThemeSettings.tsx

- line 4
    * Theme controls live under Settings (not a top-bar picker). 

## packages/dashboard/src/lib/syncRateApi.ts

- line 1
    * Browser client for the Sync Rate sidecar (`/api/*`, proxied by Vite). 

## packages/dashboard/src/lib/useSyncJobPoller.ts

- line 7
    * Polls the active Sync up job and reloads graphs whenever a phase publishes one. 

## packages/dashboard/src/syncRateStore.ts

- line 93
    * Pull the Code Map and Flows graphs from the sidecar into the store. 

## packages/dashboard/src/themes/srThemeEngine.ts

- line 10
    * Push the active Sync Rate theme onto CSS custom properties. 

## packages/dashboard/src/vite-env.d.ts

- line 1
    / <reference types="vite/client" />

## packages/dashboard/vite.config.demo.ts

- line 4
    * Demo build: static UI without a live sidecar. 

## packages/dashboard/vite.config.ts

- line 8
    *
     * Sync Rate dashboard — frontend only.
     * All API / agent / graph work lives in @sync-rate/sidecar (no Vite middleware).
     

- line 15
     Exact-match patterns: a bare "@sync-rate/schema" key would also capture its subpaths.

## packages/graph-store/src/index.ts

- line 28
    * Persist Sync Rate graphs in DuckDB while keeping JSON files as the interchange format. 

- line 161
    * Import JSON graph files from a project data directory into DuckDB. 

## packages/plugin-sdk/src/index.ts

- line 1
    *
     * Sync Rate plugin SDK — future plugins can add dashboard views, graph layouts,
     * and node renderers derived from the existing graphs without forking the app.
     

- line 18
    * DuckDB-backed query helper exposed by the sidecar. 

- line 26
    * Which graph kinds this layout applies to. 

- line 28
    * Return node id → {x,y} positions. 

- line 36
    * Optional icon name the dashboard can map. 

- line 38
    * When true, show in the main view switcher. 

- line 40
    * Render target id the dashboard mounts into. 

- line 48
    * Optional summary line for the node info panel. 

- line 69
    * In-process plugin registry used by the sidecar and dashboard bridge. 

## packages/schema/src/dataflow/graph.ts

- line 1
    *
     * Browser-safe helpers for dataflow.json: tolerant validation, indexing,
     * function inputs/outputs and upstream ("what does this variable depend on")
     * traversal. No Node imports here — the dashboard bundles this file.
     

- line 18
    *
     * The function whose code creates an edge, when the file leaves it implicit:
     * a callee's return flows into the caller (target side); every other flow is
     * written by the function that owns the source, else the target.
     

- line 50
    *
     * Validate and clean a dataflow graph. Broken entries are dropped (and
     * reported) instead of failing the whole file; edges whose endpoints are
     * missing are dropped. Never truncates by size.
     

- line 206
    * target var id -> edges flowing into it 

- line 208
    * source var id -> edges flowing out of it 

- line 211
    * function id -> functions that call it 

- line 245
    * Inputs (params), outputs (return), reads/writes (fields, globals) and locals of one function. 

- line 260
    * The variable the traversal started from. 

- line 265
    * Hops from the root for each variable (root = 0). 

- line 270
    *
     * Everything a variable depends on to get its current value: walk data-flow
     * edges backwards (target -> source) transitively. Functions are the owners
     * of the visited variables plus the functions whose code creates the flows.
     * maxVariables guards the browser on huge graphs; `truncated` says so.
     

- line 280
    * The reverse: everything a variable's value flows into. 

- line 333
    * Short human label for a variable, e.g. "count (field of Counter)". 

- line 353
    *
     * Clean an agent-written `io` block on a structural function node. Accepts
     * strings ("count: Int") or objects; returns null when nothing usable is left.
     

## packages/schema/src/dataflow/lineage.ts

- line 1
    *
     * Criterion-based backward lineage ("what does this variable's value come from?").
     *
     * Seed: the selected variable plus its same-name siblings, meaning variables with the same
     * name in the same scope (the same function for params/locals/returns, the same class for
     * fields, the same file for module globals), excluding literals. Example: a Kotlin param `x`
     * shadowed by `val x = x` gives `param:f:x` and `local:f:x`, and both are seeds.
     *
     * Walk: only def-use value edges, from a value's definition to its use, followed backwards:
     *   assign       x = expr                 (expr's variables -> x)
     *   return       return expr              (expr's variables -> the function's return value)
     *   arg          f(a)                     (a -> f's parameter)
     *   call_result  y = f(...)               (f's return value -> y)
     *   write        obj.field = v / list.add(v)   (v -> the field or global it is stored in)
     *   constructor  Foo(a)                   (a -> the field the constructor stores it in)
     * All six carry a value, so all six are walked. "Guessed" edges (calls matched only by a unique
     * name) are walked unless includeGuessed is false.
     *
     * Call-site matching (no unrelated callers): entering a callee through its return value
     * (call_result) remembers the call site's function. When the walk reaches that callee's
     * parameters, it follows only the argument edges from that same call site, not every caller
     * in the project. Starting inside a function, its parameters do follow all callers, because
     * the value really can come from any of them. Passing through a field or global (shared state)
     * forgets the call site, since any writer may have set it.
     *
     * Related callers first: when the walk reaches a parameter with no call site remembered (for
     * example through a field such as `detector.pinchPoint`, which `update(thumbTip, ...)` writes),
     * and some of the parameter's callers are functions already in the lineage, it follows only those
     * callers. A test or another feature calling the same method is skipped and counted. If no caller
     * is related (for example the selected variable is itself a parameter), all callers are followed.
     *
     * Only variables on a walked path are included. A function appears only as the container of
     * such variables; its other params and locals are not pulled in.
     *
     * Hubs: before walking upstream through a variable, count the distinct scopes (functions,
     * classes, modules) it feeds that are not already in the lineage. If that is more than hubLimit,
     * the variable is a boundary (a "shared entry"). It is shown once and the walk stops there.
     * Seeds are never boundaries.
     

- line 51
    * Stop including variables after this many (the result says truncated). 

- line 53
    * A variable feeding more than this many unrelated scopes is a boundary. 0 turns hub dampening off. 

- line 55
    * Walk edges whose call was matched only by a unique name. Default true. 

- line 61
    * Variables shown as shared entries; the walk did not continue upstream through them. 

- line 63
    * Unrelated scopes each boundary feeds (for the tooltip). 

- line 75
    * The selected variable plus variables with the same name in the same scope (not literals). 

## packages/schema/src/dataflow/types.ts

- line 1
    *
     * Data-flow graph types (dataflow.json).
     *
     * Lives beside code-map.json so function/variable detail stays out of the
     * structural map's size budget. Optional: projects without dataflow.json
     * simply have no Inputs & outputs panel.
     

- line 9
    * param = function input, return = function result, local = variable inside a
     * function, field = class/object state, global = module/top-level variable,
     * literal = a constant passed at a call site. 

- line 19
    * Function that owns a param/return/local/literal. 

- line 21
    * Class/object that owns a field. 

- line 35
    * Resolved function id, when the callee could be matched. 

- line 38
    * How the callee was matched: owner method, same file, constructor, typed receiver, or by unique name in the project. 

- line 45
    * Class/object/companion that declares the function; absent for free functions. 

- line 54
    * Fields/globals the function reads. 

- line 56
    * Fields/globals the function writes. 

- line 60
    * Plain-language summary (added by the /sync-up agent). 

- line 64
    *
     * assign: value flows into a local/param by assignment or declaration.
     * arg: a caller's argument flows into a callee parameter.
     * return: value flows into the function's return.
     * call_result: a callee's return flows into a variable/return/field.
     * write: value is stored in a field/global.
     * constructor: a constructor argument initialises a field.
     

- line 75
    * Variable id the value comes from. 

- line 77
    * Variable id the value goes to. 

- line 80
    * Function whose code creates the flow (absent for module-level code). 

- line 83
    * True when the callee was matched only by a unique name (no type info). 

- line 111
    * Inputs/outputs attached to a structural function node (optional, agent-written). 

- line 115
    * Matching variable id in dataflow.json, when known. 

## packages/schema/src/graphSchema.ts

- line 117
    * Normalize LLM alias node/edge types into canonical Sync Rate enums. 

- line 171
    * Validate and auto-fix a knowledge / domain / architecture graph JSON. 

## packages/schema/src/graphSearch.ts

- line 27
    * Fuzzy search over graph nodes. 

## packages/schema/src/types.ts

- line 1
    * Sync Rate graph model — node/edge vocabulary for maps stored in `.sync-rate/`. 

- line 77
     how the flow starts

- line 109
     edge travel

## packages/sidecar/src/agents.ts

- line 1
    *
     * Agent platform registry for Sync Rate.
     * Cursor, Claude Code, ChatGPT/Codex, Gemini CLI, and Antigravity.
     

- line 35
    * Empty when the CLI only signs in through its own interactive session. 

## packages/sidecar/src/srAgentRunner.ts

- line 1
    *
     * Runs one headless agent turn for any supported CLI and normalizes its
     * NDJSON stream into AgentEvent values. Never goes through a shell.
     

- line 11
    * read = no edits; write = edits + routine tools the CLI can auto-allow headlessly;
 * full = every tool auto-approved (widest / most dangerous CLI flags). 

- line 74
    * Env override first, then PATH, then common per-user install folders. 

- line 129
     --yolo and --approval-mode cannot be combined; yolo also turns on the sandbox by default.

- line 160
    * Cursor and Claude Code share the system / assistant / user / result envelope. 

- line 334
     already gone 

## packages/sidecar/src/srSyncJobs.ts

- line 1
    *
     * Sync up jobs: code-first always runs first (no agent tokens), then the
     * selected agent phases run one at a time and publish validated graphs.
     

- line 61
    * Graph kinds published by this job; the dashboard reloads these. 

- line 266
    * Merge streamed text into the previous text entry so the log stays readable. 

## packages/sidecar/src/srSyncPhases.ts

- line 1
    *
     * Agent phase definitions for Sync up. Each phase asks the agent for one JSON
     * file in `.sync-rate/agent-work/`; the sidecar validates and publishes it.
     

- line 19
    * Published graph file in `.sync-rate/`; summaries merge into the Code Map instead. 

- line 47
    *
     * Compact text view of the Code Map so the agent starts from facts already
     * gathered for free instead of re-reading the whole tree.
     

- line 141
    * Accepts plain JSON, or JSON wrapped in a markdown fence. 

- line 148
    * Fill envelope fields the agent tends to skip so validation focuses on content. 
