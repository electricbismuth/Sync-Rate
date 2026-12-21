import { useMemo, useState } from "react";
import { functionIO, indexDataFlow } from "@sync-rate/schema/dataflow";
import { focusMapIds, focusTitle, roleLabel, stepIsGap, stepWhere, touchWhere, touchDirection, traceFocus } from "../lib/srTrace";
import { useListedFunctions } from "../lib/useListedFunctions";
import { useSyncRateStore } from "../syncRateStore";
import { btn, btnAccent, ConfidenceDot, DirectionMark, KindBadge } from "./SrTraceBits";
import SrLineageMap from "./SrLineageMap";

/** Focus view: the ordered trace behind the chosen features / touchpoints, then functions and data flow, then Code Map nodes and files. */
export default function SrTraceFocus({ ids }: { ids: string[] }) {
  const doc = useSyncRateStore((s) => s.featureTrace);
  const graph = useSyncRateStore((s) => s.graph);
  const dataFlow = useSyncRateStore((s) => s.dataFlow);
  const selectedId = useSyncRateStore((s) => s.selectedTraceItemId);
  const selectTraceItem = useSyncRateStore((s) => s.selectTraceItem);
  const focusTrace = useSyncRateStore((s) => s.focusTrace);
  const openTraceAsk = useSyncRateStore((s) => s.openTraceAsk);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const focusOnMap = useSyncRateStore((s) => s.focusOnMap);
  const focusFeatureOnMap = useSyncRateStore((s) => s.focusFeatureOnMap);
  const [lineageId, setLineageId] = useState<string | null>(null);

  const focus = useMemo(() => (doc ? traceFocus(doc, ids) : null), [doc, ids]);
  const files = useMemo(() => (focus ? [...new Set(focus.files.map((f) => f.file))] : []), [focus]);
  const { functions, loading } = useListedFunctions(files, dataFlow);
  const index = useMemo(() => (dataFlow ? indexDataFlow(dataFlow) : null), [dataFlow]);
  const mapIds = useMemo(() => (doc ? focusMapIds(doc, ids, graph) : []), [doc, ids, graph]);
  if (!doc || !focus) return null;
  const title = focusTitle(doc, ids);

  return (
    <div className="h-full overflow-auto p-4 space-y-4" data-testid="ft-focus">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} data-testid="ft-focus-back" onClick={() => focusTrace(null)}>← All features</button>
        <h2 className="font-heading text-base text-text-primary truncate">Focus: {title}</h2>
        <span className="text-xs text-text-muted" data-testid="ft-focus-counts">
          {focus.chains.length} trace{focus.chains.length === 1 ? "" : "s"} · {focus.steps} steps · {files.length} files · {mapIds.length} Code Map nodes · {functions.length} functions · {focus.gaps} gaps
        </span>
        <div className="ml-auto flex gap-1.5">
          <button
            type="button"
            className={btn}
            data-testid="ft-focus-map"
            disabled={mapIds.length === 0}
            title={mapIds.length ? "Show only these files on the Code Map" : "None of these files are on the Code Map"}
            onClick={() => focusFeatureOnMap(title, mapIds)}
          >
            Show on Code Map
          </button>
          <button type="button" className={`${btnAccent}`} data-testid="ft-focus-ask" onClick={() => openTraceAsk(ids)}>Ask agent about this…</button>
        </div>
      </div>

      {lineageId ? (
        <SrLineageMap functionId={lineageId} onBack={() => setLineageId(null)} backLabel="Back to trace" />
      ) : (
        <>
          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-text-muted">Trace, in order</h3>
            {focus.chains.length === 0 && <p className="text-xs text-text-muted">Nothing to trace for this selection.</p>}
            {focus.chains.map((chain) => (
              <div key={chain.touchpoint.id} className="rounded-lg border border-border-subtle bg-surface/60 p-2 overflow-x-auto" data-testid={`ft-chain-${chain.touchpoint.id}`}>
                <div className="flex flex-nowrap items-stretch gap-1.5 min-w-max">
                  <button
                    type="button"
                    onClick={() => selectTraceItem(chain.touchpoint.id)}
                    className={`text-left rounded-md border px-2 py-1.5 min-w-[160px] max-w-[240px] ${selectedId === chain.touchpoint.id ? "border-accent bg-accent/10 ring-2 ring-accent" : "border-border-subtle bg-elevated"}`}
                  >
                    <div className="flex items-center gap-1">
                      <KindBadge kind={chain.touchpoint.kind} subKind={chain.touchpoint.subKind} />
                      <DirectionMark direction={touchDirection(chain.touchpoint)} />
                      <ConfidenceDot confidence={chain.touchpoint.confidence} />
                    </div>
                    <div className="text-xs text-text-primary mt-1 truncate">{chain.touchpoint.label}</div>
                    <div className="text-[10px] font-mono text-text-muted truncate">{touchWhere(chain.touchpoint)}</div>
                  </button>
                  {chain.steps.length === 0 && <span className="self-center text-xs text-text-muted px-2">No steps recorded.</span>}
                  {chain.steps.map((step, i) => {
                    const gap = stepIsGap(step);
                    return (
                      <div key={`${step.id}-${i}`} className="flex items-stretch gap-1.5">
                        <span className="self-center text-text-muted text-xs">→</span>
                        <button
                          type="button"
                          data-testid={`ft-step-${step.id}`}
                          onClick={() => {
                            selectTraceItem(step.id);
                            if (step.file) openCodePreview(step.file, step.line ?? 1);
                          }}
                          className={`text-left rounded-md border px-2 py-1.5 min-w-[140px] max-w-[220px] ${gap ? "border-dashed border-rose-400/70 bg-rose-500/10" : selectedId === step.id ? "border-accent bg-accent/10 ring-2 ring-accent" : "border-border-subtle bg-elevated"}`}
                        >
                          <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider">
                            <span className="font-mono text-accent">{i + 1}</span>
                            <span className={gap ? "text-rose-300" : "text-text-muted"}>{roleLabel(step.role)}</span>
                            <ConfidenceDot confidence={gap ? "low" : step.confidence} />
                          </div>
                          <div className="text-xs text-text-primary truncate">{gap ? `⚠ ${step.label}` : step.label}</div>
                          {step.file && <span className="block text-[10px] font-mono text-text-muted truncate">{stepWhere(step)}</span>}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          <section className="space-y-2" data-testid="ft-related-functions">
            <h3 className="text-[11px] uppercase tracking-wider text-text-muted">Functions and data flow</h3>
            {loading && functions.length === 0 && <p className="text-xs text-text-muted">Reading functions from these files…</p>}
            {!loading && functions.length === 0 && <p className="text-xs text-text-muted">No functions were found in these files.</p>}
            <div className="grid gap-2 md:grid-cols-2">
              {functions.slice(0, 40).map((fn) => {
                const io = fn.dataFlowId && index ? functionIO(index, fn.dataFlowId) : null;
                const zoomId = graph?.nodes.some((node) => node.id === `file:${fn.filePath}`) ? `file:${fn.filePath}` : fn.filePath;
                return (
                  <div key={fn.id} className="rounded-lg border border-border-subtle px-2 py-2 text-xs space-y-1">
                    <div className="font-medium text-text-primary">{fn.name}</div>
                    <p className="text-text-secondary truncate">{fn.signature}</p>
                    <p className="text-text-muted">{io?.inputs.length ?? fn.inputs} in · {io?.outputs.length ?? fn.outputs} out · {fn.filePath}:{fn.line}</p>
                    <div className="flex gap-2">
                      <button type="button" className={btn} onClick={() => focusOnMap(zoomId)}>Zoom to</button>
                      <button
                        type="button"
                        className={btn}
                        disabled={!fn.dataFlowId}
                        title={fn.dataFlowId ? "Show where this function's value comes from" : "Lineage appears after a data-flow graph is saved"}
                        onClick={() => fn.dataFlowId && setLineageId(fn.dataFlowId)}
                      >
                        Lineage
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="space-y-1.5" data-testid="ft-related-codemap">
              <h3 className="text-[11px] uppercase tracking-wider text-text-muted">Code Map</h3>
              {mapIds.length === 0 && <p className="text-xs text-text-muted">None of these files are Code Map nodes.</p>}
              {mapIds.slice(0, 40).map((id) => {
                const node = graph?.nodes.find((n) => n.id === id);
                return (
                  <div key={id} className="flex items-center gap-1.5 text-xs">
                    <span className="truncate flex-1 min-w-0 text-text-primary" title={id}>{node?.name ?? id}</span>
                    <span className="text-[10px] text-text-muted">{node?.type}</span>
                    <button type="button" className={btn} onClick={() => focusOnMap(id)} title="Show it on the Code Map">Zoom to</button>
                  </div>
                );
              })}
            </section>
            <section className="space-y-1" data-testid="ft-related-files">
              <h3 className="text-[11px] uppercase tracking-wider text-text-muted">Files and lines</h3>
              {focus.files.length === 0 && <p className="text-xs text-text-muted">No files recorded.</p>}
              {focus.files.slice(0, 60).map((row) => (
                <button key={`${row.file}:${row.line ?? 0}`} type="button" onClick={() => openCodePreview(row.file, row.line ?? 1)} className="block w-full text-left text-xs font-mono text-text-secondary hover:text-accent truncate">
                  {row.file}{row.line ? `:${row.line}` : ""}
                </button>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
