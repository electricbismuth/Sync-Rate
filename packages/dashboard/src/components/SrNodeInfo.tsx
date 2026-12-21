import { useMemo, useState } from "react";
import {
  describeVariable,
  functionIO,
  indexDataFlow,
  type DataFlowCall,
  type DataFlowEdge,
  type DataFlowIndex,
  type DataFlowVariable,
} from "@sync-rate/schema/dataflow";
import type { GraphNode } from "@sync-rate/schema/types";
import { changeMarks } from "@sync-rate/schema/changes";
import { useSyncRateStore } from "../syncRateStore";
import { OP_TEXT, OP_TEXT_CLASS } from "../lib/srMarks";
import { paneNodeFor } from "../lib/srPaneTarget";
import SrSummaryEditor from "./SrSummaryEditor";
import { btn, btnAccent } from "./SrTraceBits";

/** Data-flow function for a Code Map node: same id, or same file + name + first line. */
function dataFlowFnId(index: DataFlowIndex | null, node: GraphNode): string | null {
  if (!index) return null;
  if (index.fnsById.has(node.id)) return node.id;
  if (!node.filePath) return null;
  const name = node.name.split(".").pop();
  const hit = (index.fnsByFile.get(node.filePath) ?? []).find(
    (f) => f.name === name && (!node.lineRange || f.lineRange[0] === node.lineRange[0]),
  );
  return hit?.id ?? null;
}

function VarRow({ v, index, onMap }: { v: DataFlowVariable; index: DataFlowIndex; onMap: boolean }) {
  const [open, setOpen] = useState(false);
  const leavePaneTo = useSyncRateStore((s) => s.leavePaneTo);
  const openLineage = useSyncRateStore((s) => s.openLineage);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const label = v.kind === "return" ? "returned value" : v.name;
  const go = (run: () => void) => () => {
    setOpen(false);
    leavePaneTo(run);
  };
  return (
    <li className="relative flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-elevated" data-testid="io-row">
      <span className="font-mono text-xs text-text-primary truncate">{label}</span>
      {v.type && <span className="text-[10px] text-text-muted truncate">: {v.type}</span>}
      <span className="flex-1" />
      {v.line != null && (
        <button
          type="button"
          className="text-[10px] font-mono text-accent hover:underline shrink-0"
          onClick={() => leavePaneTo(() => openCodePreview(v.filePath, v.line ?? 1))}
          title="Jump to this line"
        >
          :{v.line}
        </button>
      )}
      <button
        type="button"
        aria-label={`Options for ${label}`}
        className="shrink-0 rounded px-1 text-text-muted hover:text-text-primary hover:bg-panel"
        onClick={() => setOpen((o) => !o)}
        data-testid="io-menu"
      >
        ...
      </button>
      {open && (
        <div
          className="absolute right-0 top-full z-20 mt-1 w-48 rounded-lg border border-border-subtle bg-panel shadow-lg p-1 text-xs"
          onMouseLeave={() => setOpen(false)}
        >
          <div className="px-2 py-1 text-[10px] text-text-muted truncate">{describeVariable(index, v)}</div>
          <button type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated" onClick={go(() => openLineage({ varId: v.id }))} data-testid="io-trace">
            Trace lineage
          </button>
          <button type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated" onClick={go(() => openCodePreview(v.filePath, v.line ?? 1))}>
            Preview line
          </button>
          {onMap && (
            <button type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated" onClick={go(() => focusItem("code-map", v.id))}>
              Show on Code Map
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function IoSection({ title, vars, index, mapIds, collapsed = false }: { title: string; vars: DataFlowVariable[]; index: DataFlowIndex; mapIds: Set<string>; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed);
  if (!vars.length) return null;
  return (
    <div>
      <button type="button" className="w-full flex items-center gap-1 text-xs font-semibold text-text-muted mb-0.5" onClick={() => setOpen((o) => !o)}>
        <span className="font-mono w-3">{open ? "−" : "+"}</span>
        {title}
        <span className="font-normal">({vars.length})</span>
      </button>
      {open && (
        <ul className="space-y-0.5">
          {vars.map((v) => <VarRow key={v.id} v={v} index={index} onMap={mapIds.has(v.id)} />)}
        </ul>
      )}
    </div>
  );
}

function CallRow({ call, filePath, index, onMap }: { call: DataFlowCall; filePath: string; index: DataFlowIndex; onMap: boolean }) {
  const [open, setOpen] = useState(false);
  const leavePaneTo = useSyncRateStore((s) => s.leavePaneTo);
  const openLineage = useSyncRateStore((s) => s.openLineage);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const target = call.targetId ? index.fnsById.get(call.targetId) : undefined;
  const text = `${call.callee}(${(call.args ?? []).join(", ")})`;
  const close = (run: () => void) => () => {
    setOpen(false);
    leavePaneTo(run);
  };
  return (
    <li className="relative flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-elevated" data-testid="call-row">
      <span className="font-mono text-xs text-text-primary truncate" title={text}>{text}</span>
      <span className="flex-1" />
      <button type="button" className="text-[10px] font-mono text-accent hover:underline shrink-0" onClick={() => leavePaneTo(() => openCodePreview(filePath, call.line))} title="Jump to this line">
        :{call.line}
      </button>
      <button type="button" aria-label={`Options for ${call.callee}`} className="shrink-0 rounded px-1 text-text-muted hover:text-text-primary hover:bg-panel" onClick={() => setOpen((o) => !o)}>
        ...
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-56 rounded-lg border border-border-subtle bg-panel shadow-lg p-1 text-xs" onMouseLeave={() => setOpen(false)}>
          {target?.params.map((p, i) => (
            <button key={p.varId} type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated truncate" onClick={close(() => openLineage({ varId: p.varId }))}>
              Trace {p.name}{call.args?.[i] ? ` (gets ${call.args[i]})` : ""}
            </button>
          ))}
          {target && (
            <button type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated" onClick={close(() => openLineage({ functionId: target.id }))}>
              Trace {target.name}
            </button>
          )}
          {target && onMap && (
            <button type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated" onClick={close(() => focusItem("code-map", target.id))}>
              Open {target.name} on Code Map
            </button>
          )}
          <button type="button" className="w-full text-left rounded px-2 py-1 hover:bg-elevated" onClick={close(() => openCodePreview(filePath, call.line))}>
            Preview line
          </button>
          {!target && <div className="px-2 py-1 text-[10px] text-text-muted">Not a function in this project.</div>}
        </div>
      )}
    </li>
  );
}

/** Values checked by an if, loop, or switch inside this function, before it changes something. */
function decisionInputs(index: DataFlowIndex, edges: DataFlowEdge[], fnId: string): DataFlowVariable[] {
  const seen = new Set<string>();
  const out: DataFlowVariable[] = [];
  for (const e of edges) {
    if (e.kind !== "control" || e.functionId !== fnId || seen.has(e.source)) continue;
    seen.add(e.source);
    const v = index.varsById.get(e.source);
    if (v) out.push(v);
  }
  return out;
}

function NodeLink({ node, onPick }: { node: GraphNode; onPick: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onPick(node.id)} className="w-full text-left rounded-md px-1.5 py-1 hover:bg-elevated flex items-center gap-1.5">
      <span className="text-[9px] uppercase tracking-wide text-text-muted w-12 shrink-0 truncate">{node.type}</span>
      <span className="text-xs truncate">{node.name}</span>
    </button>
  );
}

/**
 * Info for a clicked node: functions, classes, and files get their own pane; a variable or
 * constant shows its file, with a strip for the value itself. `nodeId` overrides the selection.
 */
export default function SrNodeInfo({ nodeId, embedded = false }: { nodeId?: string; embedded?: boolean }) {
  const selected = useSyncRateStore((s) => s.selectedNode());
  const view = useSyncRateStore((s) => s.view);
  const graph = useSyncRateStore((s) => s.graph);
  const domainGraph = useSyncRateStore((s) => s.domainGraph);
  const clicked = nodeId ? graph?.nodes.find((n) => n.id === nodeId) ?? domainGraph?.nodes.find((n) => n.id === nodeId) ?? null : selected;
  const node = clicked ? paneNodeFor(graph, clicked) : null;
  const picked = clicked && node && clicked.id !== node.id ? clicked : null;
  const dataFlow = useSyncRateStore((s) => s.dataFlow);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const leavePaneTo = useSyncRateStore((s) => s.leavePaneTo);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const openLineage = useSyncRateStore((s) => s.openLineage);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const selectNode = useSyncRateStore((s) => s.selectNode);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const setSidePaneTab = useSyncRateStore((s) => s.setSidePaneTab);
  const index = useMemo(() => (dataFlow ? indexDataFlow(dataFlow) : null), [dataFlow]);

  const inFlows = Boolean(node && view === "flows" && domainGraph?.nodes.some((n) => n.id === node.id));
  const source = inFlows ? domainGraph : graph;
  const mapView = inFlows ? "flows" : "code-map";
  const preview = (file: string, line: number) => leavePaneTo(() => openCodePreview(file, line));
  const lineage = (target: { varId?: string; functionId?: string }) => leavePaneTo(() => openLineage(target));

  const related = useMemo(() => {
    if (!node || !source) return null;
    const byId = new Map(source.nodes.map((n) => [n.id, n]));
    const out = { members: [] as GraphNode[], parent: null as GraphNode | null, calls: [] as GraphNode[], callers: [] as GraphNode[], other: [] as string[] };
    for (const e of source.edges) {
      if (e.source === node.id && (e.type === "contains" || e.type === "contains_flow" || e.type === "flow_step")) {
        const n = byId.get(e.target);
        if (n) out.members.push(n);
      } else if (e.target === node.id && (e.type === "contains" || e.type === "contains_flow")) {
        out.parent = byId.get(e.source) ?? out.parent;
      } else if (e.type === "calls" && e.source === node.id) {
        const n = byId.get(e.target);
        if (n) out.calls.push(n);
      } else if (e.type === "calls" && e.target === node.id) {
        const n = byId.get(e.source);
        if (n) out.callers.push(n);
      } else if ((e.source === node.id || e.target === node.id) && out.other.length < 20) {
        const other = e.source === node.id ? e.target : e.source;
        out.other.push(`${e.source === node.id ? "to" : "from"} ${byId.get(other)?.name ?? other} (${e.type})`);
      }
    }
    return out;
  }, [node, source]);

  if (!node) {
    return <div className="p-4 text-sm text-text-muted">Click a node to see its details here.</div>;
  }

  const fnId = node.type === "function" ? dataFlowFnId(index, node) : null;
  const io = index && fnId ? functionIO(index, fnId) : null;
  const dfFn = fnId ? index?.fnsById.get(fnId) : undefined;
  const decisions = index && fnId && dataFlow ? decisionInputs(index, dataFlow.edges, fnId) : [];
  const projectCalls = dfFn?.calls.filter((c) => c.targetId) ?? [];
  const isTraceableVar = node.type === "variable" && Boolean(index?.varsById.has(node.id));
  const pickedVar = picked ? index?.varsById.get(picked.id) : undefined;
  const pickedLine = picked?.lineRange?.[0];
  const mapIds = new Set(graph?.nodes.map((n) => n.id) ?? []);
  const flowIds = new Set(domainGraph?.nodes.map((n) => n.id) ?? []);
  const line = node.lineRange?.[0];
  const mark = changeMarks(changes, mapView).get(node.id);
  const pick = (id: string) => leavePaneTo(() => (inFlows ? selectNode(id) : focusItem("code-map", id)));
  const zoomId = picked && mapIds.has(picked.id) ? picked.id : node.id;
  const canZoom = inFlows ? flowIds.has(node.id) : mapIds.has(zoomId);
  const zoomTo = () => {
    showSummary(false);
    setSidePaneTab("details");
    if (inFlows) focusItem("flows", node.id);
    else focusItem("code-map", zoomId);
  };

  return (
    <div className={embedded ? "space-y-4" : "p-4 space-y-4 overflow-auto h-full"} data-testid="node-info">
      {picked && (
        <div className="rounded-lg border border-accent/30 bg-accent/5 px-2.5 py-2 space-y-1.5" data-testid="node-picked">
          <div className="text-[10px] uppercase tracking-wide text-text-muted">You picked {pickedVar ? describeVariable(index!, pickedVar) : picked.type}</div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm text-text-primary">{picked.name}</span>
            {picked.filePath && pickedLine != null && (
              <button type="button" className="text-[11px] font-mono text-accent hover:underline" onClick={() => preview(picked.filePath!, pickedLine)} title="Jump to this line">
                line {pickedLine}
              </button>
            )}
            <span className="flex-1" />
            {pickedVar && (
              <button type="button" className={btn} onClick={() => lineage({ varId: pickedVar.id })} data-testid="node-trace-picked">Trace lineage</button>
            )}
          </div>
          <p className="text-[11px] text-text-muted">Showing the file it lives in.</p>
        </div>
      )}
      <div>
        <div className="text-[10px] uppercase tracking-wide text-text-muted">
          {node.type}
          {node.tags?.length ? ` · ${node.tags.slice(0, 3).join(", ")}` : ""}
        </div>
        <h2 className="font-heading text-lg font-semibold break-words">{node.name}</h2>
        {mark && (
          <div className={`text-[11px] ${OP_TEXT_CLASS[mark.op]}`}>
            {mark.status === "proposed" ? "Proposed: " : ""}{OP_TEXT[mark.op]}{mark.note ? ` - ${mark.note}` : ""}
          </div>
        )}
        {related?.parent && (
          <button type="button" className="text-[11px] text-text-muted hover:text-accent" onClick={() => pick(related.parent!.id)}>
            in {related.parent.name}
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          className={btn}
          disabled={!canZoom}
          onClick={zoomTo}
          title={canZoom ? (inFlows ? "Zoom to this on Flows" : "Zoom to this on the Code Map") : "Not on the current map"}
          data-testid="node-zoom-to"
        >
          Zoom to
        </button>
        {node.filePath && (
          <>
            <button
              type="button"
              className="text-[11px] font-mono rounded-full border border-border-subtle px-2 py-0.5 text-accent hover:border-accent/60 break-all text-left"
              onClick={() => preview(node.filePath!, line ?? 1)}
              title="Jump to this line"
            >
              {node.filePath}{line ? `:${line}` : ""}
            </button>
            <button type="button" className={btnAccent} onClick={() => preview(node.filePath!, line ?? 1)} data-testid="node-preview">
              Preview code
            </button>
          </>
        )}
      </div>

      <SrSummaryEditor view={mapView} nodeId={node.id} value={node.summary ?? ""} label={node.name} />

      {io && index && (
        <div className="space-y-2" data-testid="node-io">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-text-muted flex-1">Inputs and outputs</h3>
            <button type="button" className={btn} onClick={() => lineage({ functionId: fnId! })}>Trace lineage</button>
          </div>
          {index.fnsById.get(fnId!)?.signature && (
            <p className="text-[11px] font-mono text-text-secondary break-all">{index.fnsById.get(fnId!)!.signature}</p>
          )}
          <IoSection title="Inputs" vars={io.inputs} index={index} mapIds={mapIds} />
          <IoSection title="Outputs" vars={io.outputs} index={index} mapIds={mapIds} />
          {!io.outputs.length && (io.writes.length > 0 || projectCalls.length > 0) && (
            <p className="text-[11px] text-text-muted">It returns nothing. Its results are what it changes and the calls it makes.</p>
          )}
          <IoSection title="What it changes" vars={io.writes} index={index} mapIds={mapIds} />
          {projectCalls.length > 0 && (
            <div data-testid="node-calls-made">
              <div className="text-xs font-semibold text-text-muted mb-0.5">Calls it makes <span className="font-normal">({projectCalls.length})</span></div>
              <ul className="space-y-0.5">
                {projectCalls.map((c, i) => <CallRow key={`${c.callee}:${c.line}:${i}`} call={c} filePath={dfFn!.filePath} index={index} onMap={mapIds.has(c.targetId!)} />)}
              </ul>
            </div>
          )}
          <IoSection title="Decisions depend on" vars={decisions} index={index} mapIds={mapIds} />
          <IoSection title="Reads" vars={io.reads} index={index} mapIds={mapIds} collapsed />
          <IoSection title="Local values" vars={io.locals} index={index} mapIds={mapIds} collapsed />
          {!io.inputs.length && !io.outputs.length && !io.reads.length && !io.writes.length && !projectCalls.length && (
            <p className="text-[11px] text-text-muted">No inputs or outputs found for this function.</p>
          )}
        </div>
      )}
      {node.type === "function" && !io && (
        <p className="text-[11px] text-text-muted">Inputs and outputs appear after a data-flow scan (Sync up).</p>
      )}

      {isTraceableVar && (
        <div className="flex gap-2">
          <button type="button" className={btnAccent} onClick={() => lineage({ varId: node.id })} data-testid="node-trace-var">Trace lineage</button>
        </div>
      )}

      {related && related.members.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-text-muted mb-1">Inside ({related.members.length})</h3>
          <div className="max-h-56 overflow-auto">
            {related.members.slice(0, 120).map((m) => <NodeLink key={m.id} node={m} onPick={pick} />)}
          </div>
        </div>
      )}
      {related && related.calls.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-text-muted mb-1">Calls ({related.calls.length})</h3>
          {related.calls.slice(0, 30).map((m) => <NodeLink key={m.id} node={m} onPick={pick} />)}
        </div>
      )}
      {related && related.callers.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-text-muted mb-1">Called by ({related.callers.length})</h3>
          {related.callers.slice(0, 30).map((m) => <NodeLink key={m.id} node={m} onPick={pick} />)}
        </div>
      )}
      {related && related.other.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-text-muted mb-1">Other links</h3>
          <ul className="space-y-0.5 text-[11px] text-text-secondary">
            {related.other.map((t, i) => <li key={i} className="truncate">{t}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
