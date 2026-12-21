# Quick start — analyzer and Sync up

**In plain words:** **Sync up** builds the maps. The first step, the code-first scan, reads your code and builds the Code Map without AI. After that, the agent can build the other maps if you tick them. Full steps: [Run Sync up](../guide/sync-up.md).

## Analyzer (`@sync-rate/analyzer`)

Deterministic **code-first** scan: inventory + Code Map without spending agent tokens.

- Runs as the `code-first` phase of Sync up.
- Writes into `.sync-rate/` (and the graph store).
- Scanner choice: **Sync Rate scanner** (default) or **Tree-sitter** (JS/TS, Python, Go, Rust, Java, Ruby, C#; other languages fall back).

Force Tree-sitter from the environment when the UI does not send a choice:

```bash
export SYNC_RATE_SCANNER=tree-sitter
```

## Sync up (in the app)

1. Open a project (or create one).
2. Open **Sync up** in the menu bar (or use Sync options on the start screen).
3. Pick agent phases (Flows, Feature Trace, Architecture, UI, tour, plugin phases, …).
4. Start sync. Code-first runs first; agent phases follow when selected.

Maps land in Feature Trace, Architecture, Flows, Code Map, UI, and any plugin tabs.

More detail: [Open existing](../guide/03-open-existing.md) and [Views](../guide/05-views.md).
