import { useEffect, useMemo, useState } from "react";
import type { FeatureTraceDoc, TraceFeature } from "@sync-rate/schema/maps";
import { changeMarks, withProposals, type ChangeRecord } from "@sync-rate/schema/changes";
import { markClass, OP_TEXT, OP_TEXT_CLASS, toMark } from "../lib/srMarks";
import { startSyncJob } from "../lib/syncRateApi";
import { featureGaps, kindMark, stepWhere, touchChain, touchDirection, touchGaps, touchWhere, touchesOf, traceCounts, traceKinds } from "../lib/srTrace";
import { useSyncRateStore } from "../syncRateStore";
import { btn, btnAccent, ConfidenceDot, DirectionMark, ExpandToggle, KindBadge } from "./SrTraceBits";
import SrTraceAskDialog from "./SrTraceAskDialog";
import SrTraceCoverage from "./SrTraceCoverage";
import SrTraceFocus from "./SrTraceFocus";
import SrTraceSyncStatus from "./SrTraceSyncStatus";

function featureKinds(doc: FeatureTraceDoc, feature: TraceFeature): string[] {
  const kinds: string[] = [];
  for (const touch of touchesOf(doc, feature)) if (!kinds.includes(touch.kind)) kinds.push(touch.kind);
  return kinds;
}

function MarkTag({ change }: { change: ChangeRecord | undefined }) {
  if (!change) return null;
  return (
    <span className={`text-[10px] shrink-0 ${OP_TEXT_CLASS[change.op]}`} title={change.note}>
      {change.status === "proposed" ? "proposed " : ""}{OP_TEXT[change.op].toLowerCase()}
    </span>
  );
}

function FeatureCard({
  doc,
  feature,
  kindFilter,
  query,
  marks,
}: {
  doc: FeatureTraceDoc;
  feature: TraceFeature;
  kindFilter: Set<string>;
  query: string;
  marks: Map<string, ChangeRecord>;
}) {
  const expanded = useSyncRateStore((s) => s.expandedFeatures.includes(feature.id));
  const toggleExpanded = useSyncRateStore((s) => s.toggleFeatureExpanded);
  const selection = useSyncRateStore((s) => s.traceSelection);
  const toggleSel = useSyncRateStore((s) => s.toggleTraceSelection);
  const selectedId = useSyncRateStore((s) => s.selectedTraceItemId);
  const selectItem = useSyncRateStore((s) => s.selectTraceItem);
  const focusTrace = useSyncRateStore((s) => s.focusTrace);
  const q = query.trim().toLowerCase();
  const filtering = kindFilter.size > 0 || q.length > 0;
  const all = touchesOf(doc, feature);
  const tps = all
    .filter((t) => kindFilter.size === 0 || kindFilter.has(t.kind))
    .filter((t) => !q || `${t.label} ${t.summary} ${t.subKind} ${feature.name}`.toLowerCase().includes(q));
  if (filtering && tps.length === 0) return null;
  const gaps = featureGaps(doc, feature);
  const isSel = selectedId === feature.id;
  return (
    <div
      data-testid={`ft-feature-${feature.id}`}
      data-ft-id={feature.id}
      className={`rounded-xl border bg-surface transition-colors ${isSel ? "border-accent ring-2 ring-accent" : "border-border-subtle hover:border-accent/40"} ${markClass(toMark(marks.get(feature.id)))}`}
    >
      <div className="flex items-start gap-2 px-3 py-2.5 cursor-pointer" onClick={() => selectItem(feature.id)} onDoubleClick={() => focusTrace([feature.id])}>
        <input
          type="checkbox"
          data-testid={`ft-select-${feature.id}`}
          className="mt-1 accent-[var(--color-accent)]"
          checked={selection.includes(feature.id)}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleSel(feature.id)}
          aria-label={`Select ${feature.name}`}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`font-heading text-sm text-text-primary truncate ${marks.get(feature.id)?.op === "remove" ? "line-through" : ""}`}>{feature.name}</span>
            <ConfidenceDot confidence={feature.confidence} />
            <MarkTag change={marks.get(feature.id)} />
          </div>
          {feature.summary && <p className="text-[11px] text-text-secondary line-clamp-2 mt-0.5">{feature.summary}</p>}
          <div className="flex flex-wrap items-center gap-1 mt-1.5">
            {featureKinds(doc, feature).map((k) => <KindBadge key={k} kind={k} />)}
            <span className="text-[10px] text-text-muted ml-1">{tps.length} touchpoint{tps.length === 1 ? "" : "s"}</span>
            {gaps > 0 && (
              <span data-testid="ft-gaps" className="text-[10px] px-1.5 rounded bg-rose-500/15 text-rose-300">{gaps} gap{gaps === 1 ? "" : "s"}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            className={btn}
            data-testid={`ft-focus-${feature.id}`}
            onClick={(e) => { e.stopPropagation(); focusTrace([feature.id]); }}
            title="Show all the code related to this feature"
          >
            Focus
          </button>
          <ExpandToggle expanded={expanded} onToggle={() => toggleExpanded(feature.id)} count={tps.length} label={`${feature.name} touchpoints`} testId={`ft-toggle-${feature.id}`} />
        </div>
      </div>
      {expanded && (
        <ul className="border-t border-border-subtle divide-y divide-border-subtle/60">
          {tps.length === 0 && <li className="px-3 py-2 text-xs text-text-muted">No touchpoints recorded for this feature.</li>}
          {tps.map((t) => {
            const chain = touchChain(doc, t);
            const tGaps = touchGaps(doc, t);
            return (
              <li
                key={t.id}
                data-testid={`ft-touchpoint-${t.id}`}
                data-ft-id={t.id}
                className={`flex items-center gap-2 px-3 py-1.5 cursor-pointer ${selectedId === t.id ? "bg-accent/10 ring-[3px] ring-inset ring-accent" : "hover:bg-elevated/60"} ${markClass(toMark(marks.get(t.id)))}`}
                onClick={() => selectItem(t.id)}
                onDoubleClick={() => focusTrace([t.id])}
              >
                <input
                  type="checkbox"
                  data-testid={`ft-select-${t.id}`}
                  className="accent-[var(--color-accent)]"
                  checked={selection.includes(t.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleSel(t.id)}
                  aria-label={`Select ${t.label}`}
                />
                <KindBadge kind={t.kind} subKind={t.subKind} />
                <span className="text-xs text-text-primary truncate flex-1 min-w-[7rem]" title={t.summary}>{t.label}</span>
                <span className="text-[10px] font-mono text-text-muted truncate min-w-0 max-w-[140px] shrink-[3] hidden xl:inline" title={touchWhere(t) || (chain[0] ? stepWhere(chain[0]) : "")}>
                  {touchWhere(t)}
                </span>
                <DirectionMark direction={touchDirection(t)} />
                <span className="text-[10px] text-text-muted shrink-0">{chain.length} step{chain.length === 1 ? "" : "s"}</span>
                {tGaps > 0 && <span className="text-[10px] text-rose-300 shrink-0" title="The chain breaks here">⚠ {tGaps}</span>}
                <ConfidenceDot confidence={t.confidence} />
                <MarkTag change={marks.get(t.id)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Feature Trace: expandable feature cards with touchpoint rows, multi-select, Focus, Coverage and Ask. */
export default function SrFeatureTraceView() {
  const baseDoc = useSyncRateStore((s) => s.featureTrace);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const viewFocus = useSyncRateStore((s) => s.viewFocus);
  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const doc = useMemo(() => withProposals("feature-trace", baseDoc, changes, projectName), [baseDoc, changes, projectName]);
  const marks = useMemo(() => changeMarks(changes, "feature-trace"), [changes]);
  const session = useSyncRateStore((s) => s.session);
  const running = useSyncRateStore((s) => s.syncJob?.status === "running");
  const focusIds = useSyncRateStore((s) => s.traceFocusIds);
  const selection = useSyncRateStore((s) => s.traceSelection);
  const clearSelection = useSyncRateStore((s) => s.clearTraceSelection);
  const openTraceAsk = useSyncRateStore((s) => s.openTraceAsk);
  const focusTrace = useSyncRateStore((s) => s.focusTrace);
  const setExpanded = useSyncRateStore((s) => s.setExpandedFeatures);
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setError = useSyncRateStore((s) => s.setError);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<Set<string>>(new Set());
  const counts = useMemo(() => (doc ? traceCounts(doc) : null), [doc]);
  const kinds = useMemo(() => (doc ? traceKinds(doc) : []), [doc]);

  useEffect(() => {
    if (viewFocus?.view !== "feature-trace") return;
    const timer = window.setTimeout(() => {
      document.querySelector(`[data-ft-id="${CSS.escape(viewFocus.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [viewFocus]);

  const build = async () => {
    if (!session) return;
    try {
      setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["feature-trace"] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  if (!doc || !counts) {
    return (
      <div className="h-full w-full flex items-center justify-center p-8" data-testid="ft-empty">
        <div className="max-w-md text-center space-y-3">
          <h2 className="text-base font-semibold text-text-primary">No Feature Trace yet</h2>
          <p className="text-sm leading-relaxed text-text-secondary">
            Feature Trace starts from what a person sees, hears or touches — screens, buttons, settings, commands, notifications — and follows each one through the code, in order.
          </p>
          <p className="text-xs text-text-secondary">A full Sync up builds it. You can also build it on its own: the agent reads the project and saves the Feature Trace.</p>
          <button
            type="button"
            onClick={() => void build()}
            disabled={running || !session}
            data-testid="ft-generate"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-accent/20 text-accent hover:bg-accent/30 disabled:opacity-40"
          >
            {running ? "A sync is already running" : "Build Feature Trace"}
          </button>
          <div className="flex justify-center"><SrTraceSyncStatus /></div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col min-h-0" data-testid="feature-trace-view">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-border-subtle bg-surface shrink-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-accent/20 text-accent">Feature Trace</span>
        <span className="text-xs text-text-muted" data-testid="ft-counts">
          {counts.features} features · {counts.touchpoints} touchpoints · {counts.steps} steps · {counts.gaps} gaps
        </span>
        <SrTraceCoverage />
        <div className="flex items-center gap-2 ml-auto">
          {selection.length > 0 && (
            <>
              <span className="text-xs text-text-secondary" data-testid="ft-selected-count">{selection.length} selected</span>
              <button type="button" className={btn} onClick={() => focusTrace(selection)} data-testid="ft-focus-selection">Focus</button>
              <button type="button" className={btnAccent} onClick={() => openTraceAsk(selection)} data-testid="ft-ask-open">Ask agent…</button>
              <button type="button" className={btn} onClick={clearSelection} data-testid="ft-clear-selection">Clear</button>
            </>
          )}
          <button
            type="button"
            className={btn}
            onClick={() => void build()}
            disabled={running || !session}
            data-testid="ft-regenerate"
            title="Ask the agent to rebuild the Feature Trace (a Sync up job with only this phase)"
          >
            {running ? "Syncing…" : "Rebuild"}
          </button>
        </div>
      </div>
      {!focusIds && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-border-subtle/60 shrink-0">
          <input
            data-testid="ft-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter features and touchpoints…"
            className="w-56 rounded-md border border-border-subtle bg-elevated px-2 py-1 text-xs text-text-primary focus:outline-none focus:border-accent/60"
          />
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              data-testid={`ft-kind-filter-${k}`}
              onClick={() => setKindFilter((prev) => {
                const next = new Set(prev);
                if (next.has(k)) next.delete(k);
                else next.add(k);
                return next;
              })}
              className={`text-[11px] px-2 py-0.5 rounded-full border ${kindFilter.has(k) ? "border-accent bg-accent/15 text-accent" : "border-border-subtle text-text-secondary hover:text-text-primary"}`}
              title={kindMark(k).label}
            >
              {kindMark(k).label} {counts.byKind[k]}
            </button>
          ))}
          <div className="ml-auto flex gap-1.5">
            <button type="button" className={btn} data-testid="ft-expand-all" onClick={() => setExpanded(doc.features.map((f) => f.id))}>+ Expand all</button>
            <button type="button" className={btn} data-testid="ft-collapse-all" onClick={() => setExpanded([])}>− Collapse all</button>
          </div>
        </div>
      )}
      <div className="flex-1 min-h-0 relative">
        {focusIds ? (
          <SrTraceFocus ids={focusIds} />
        ) : (
          <div className="h-full overflow-auto p-4">
            {doc.summary && <p className="text-xs text-text-secondary mb-3 max-w-4xl">{doc.summary}</p>}
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3 items-start">
              {doc.features.map((f) => <FeatureCard key={f.id} doc={doc} feature={f} kindFilter={kindFilter} query={query} marks={marks} />)}
            </div>
          </div>
        )}
        <div className="absolute bottom-3 left-3 z-10"><SrTraceSyncStatus /></div>
      </div>
      <SrTraceAskDialog />
    </div>
  );
}
