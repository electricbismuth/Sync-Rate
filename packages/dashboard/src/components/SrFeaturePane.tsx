import { useMemo } from "react";
import { featureGaps, kindMark, roleLabel, stepIsGap, stepWhere, touchChain, touchDirection, touchWhere, touchesOf, traceCounts } from "../lib/srTrace";
import { useSyncRateStore } from "../syncRateStore";
import { ConfidenceDot, DirectionMark, KindBadge } from "./SrTraceBits";
import SrSummaryEditor from "./SrSummaryEditor";

const paneBtn =
  "px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider rounded border border-border-subtle text-text-secondary hover:text-accent hover:border-accent/40 disabled:opacity-40";

/** Side pane: overview, or the selected feature / touchpoint / step with Focus, Zoom to and Ask agent. */
export default function SrFeaturePane() {
  const doc = useSyncRateStore((s) => s.featureTrace);
  const selectedId = useSyncRateStore((s) => s.selectedTraceItemId);
  const selection = useSyncRateStore((s) => s.traceSelection);
  const toggleSel = useSyncRateStore((s) => s.toggleTraceSelection);
  const selectItem = useSyncRateStore((s) => s.selectTraceItem);
  const focusTrace = useSyncRateStore((s) => s.focusTrace);
  const openTraceAsk = useSyncRateStore((s) => s.openTraceAsk);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const focusOnMap = useSyncRateStore((s) => s.focusOnMap);
  const graph = useSyncRateStore((s) => s.graph);
  const counts = useMemo(() => (doc ? traceCounts(doc) : null), [doc]);

  if (!doc || !counts) return <div className="p-4 text-sm text-text-muted">No Feature Trace for this project yet.</div>;

  const feature = doc.features.find((f) => f.id === selectedId);
  const tp = doc.touchpoints.find((t) => t.id === selectedId);
  const step = doc.steps.find((s) => s.id === selectedId);

  if (!feature && !tp && !step) {
    return (
      <div className="p-4 space-y-3 text-sm" data-testid="ft-info-overview">
        <h2 className="font-heading text-lg text-text-primary">Feature Trace</h2>
        <p className="text-xs text-text-secondary">{doc.summary || "What people see, hear or touch, and the code path behind each."}</p>
        <p className="text-xs text-text-muted">{counts.features} features · {counts.touchpoints} touchpoints · {counts.steps} steps · {counts.gaps} gaps</p>
        <p className="text-xs text-text-muted">Press + on a feature to see its touchpoints. Click one for details, Focus to see all its code, or tick several and use Ask agent.</p>
      </div>
    );
  }

  const id = (feature ?? tp ?? step)!.id;
  const mapId = (file: string | undefined) => {
    if (!file || !graph) return null;
    return graph.nodes.find((n) => n.id === `file:${file}` || n.filePath === file)?.id ?? null;
  };
  const zoomTarget = tp ? mapId(tp.evidence[0]?.file) : step ? mapId(step.file) : null;
  const actions = (
    <div className="flex flex-wrap items-center gap-1.5 mb-3">
      <button type="button" className={paneBtn} data-testid="ft-info-focus" onClick={() => focusTrace([id])} title="Show all the code related to it">Focus</button>
      {!feature && (
        <button type="button" className={paneBtn} data-testid="ft-info-zoom" disabled={!zoomTarget} onClick={() => zoomTarget && focusOnMap(zoomTarget)} title={zoomTarget ? "Show it on the Code Map" : "Not a Code Map node"}>
          Zoom to
        </button>
      )}
      <button type="button" className={paneBtn} data-testid="ft-info-ask" onClick={() => openTraceAsk(selection.includes(id) ? selection : [id])}>Ask agent</button>
      {!step && (
        <label className="flex items-center gap-1 text-[11px] text-text-secondary ml-1">
          <input type="checkbox" checked={selection.includes(id)} onChange={() => toggleSel(id)} className="accent-[var(--color-accent)]" /> Selected
        </label>
      )}
    </div>
  );

  if (feature) {
    const touches = touchesOf(doc, feature);
    const gaps = featureGaps(doc, feature);
    return (
      <div className="p-4" data-testid="ft-info-feature">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-accent">Feature</span>
          <ConfidenceDot confidence={feature.confidence} />
        </div>
        <h2 className="font-heading text-lg text-text-primary mb-1">{feature.name}</h2>
        <div className="mb-2"><SrSummaryEditor view="feature-trace" nodeId={feature.id} itemKind="feature" value={feature.summary} label={feature.name} /></div>
        <p className="text-[11px] text-text-muted mb-3">{touches.length} touchpoints{gaps > 0 ? ` · ${gaps} gap${gaps === 1 ? "" : "s"}` : ""}</p>
        {actions}
        <h3 className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Touchpoints</h3>
        <ul className="space-y-1 mb-3">
          {touches.map((t) => (
            <li key={t.id} className="flex items-center gap-1.5 text-xs cursor-pointer hover:text-accent" onClick={() => selectItem(t.id)}>
              <KindBadge kind={t.kind} compact /> <span className="truncate">{t.label}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (tp) {
    const chain = touchChain(doc, tp);
    return (
      <div className="p-4" data-testid="ft-info-touchpoint">
        <div className="flex items-center gap-1.5 mb-1">
          <KindBadge kind={tp.kind} subKind={tp.subKind} />
          <span className="text-[10px] text-text-muted">{kindMark(tp.kind).label}</span>
          <DirectionMark direction={touchDirection(tp)} />
          <ConfidenceDot confidence={tp.confidence} />
        </div>
        <h2 className="font-heading text-lg text-text-primary mb-1">{tp.label}</h2>
        <div className="mb-3"><SrSummaryEditor view="feature-trace" nodeId={tp.id} itemKind="touchpoint" value={tp.summary} label={tp.label} /></div>
        {actions}
        <h3 className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Evidence</h3>
        <ul className="space-y-1 mb-3" data-testid="ft-info-evidence">
          {tp.evidence.length === 0 && <li className="text-xs text-text-muted">No evidence recorded.</li>}
          {tp.evidence.map((ev, i) => (
            <li key={i} className="text-[11px] font-mono text-text-secondary">
              <button type="button" className="hover:text-accent text-left" onClick={() => openCodePreview(ev.file, ev.line ?? 1)}>{ev.file}{ev.line ? `:${ev.line}` : ""}</button>
            </li>
          ))}
        </ul>
        <h3 className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Trace ({chain.length} steps)</h3>
        <ol className="space-y-1 mb-3">
          {chain.map((s, i) => (
            <li key={`${i}-${s.id}`} className={`text-xs cursor-pointer ${stepIsGap(s) ? "text-rose-300" : "text-text-secondary hover:text-accent"}`} onClick={() => selectItem(s.id)}>
              <span className="font-mono text-accent mr-1">{i + 1}.</span>
              <span className="text-text-muted mr-1">{roleLabel(s.role)}</span>
              {stepIsGap(s) ? `⚠ ${s.label}` : s.label}
              {s.file && <span className="block pl-4 text-[10px] font-mono text-text-muted truncate">{stepWhere(s)}</span>}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const s = step!;
  const gap = stepIsGap(s);
  return (
    <div className="p-4" data-testid="ft-info-step">
      <div className="flex items-center gap-1.5 mb-1">
        <span className={`text-[10px] font-semibold uppercase tracking-wider ${gap ? "text-rose-300" : "text-accent"}`}>{gap ? "Gap" : roleLabel(s.role)}</span>
        <ConfidenceDot confidence={gap ? "low" : s.confidence} />
      </div>
      <h2 className="font-heading text-lg text-text-primary mb-1">{s.label}</h2>
      <div className="mb-2"><SrSummaryEditor view="feature-trace" nodeId={s.id} itemKind="step" value={s.summary} label={s.label} /></div>
      {gap && s.gapReason && <p className="text-xs text-rose-300 mb-2">{s.gapReason}</p>}
      {s.file && (
        <button type="button" className="block text-[11px] font-mono text-text-secondary hover:text-accent mb-3" onClick={() => openCodePreview(s.file, s.line ?? 1)}>{stepWhere(s)}</button>
      )}
      {actions}
    </div>
  );
}
