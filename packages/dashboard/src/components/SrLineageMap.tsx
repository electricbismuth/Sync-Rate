import { useEffect, useMemo, useState } from "react";
import { Background, ReactFlow, type Edge, type Node, type ReactFlowInstance } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  DEFAULT_HUB_LIMIT,
  describeVariable,
  downstreamOf,
  functionIO,
  indexDataFlow,
  lineageOf,
  type DataFlowVariable,
} from "@sync-rate/schema/dataflow";
import { codeNodeAt, fileNodeOf } from "../lib/srPaneTarget";
import { layoutLineageSpots } from "../lib/srLineageLayout";
import { mapEdgeLook, pinEdgeHandles, spreadLanes } from "../lib/srMapStyle";
import { useSyncRateStore } from "../syncRateStore";
import { SrArcEdge, SrBandEdge } from "./SrArcEdge";
import SrCustomNode from "./SrCustomNode";
import SrMapControls from "./SrMapControls";
import { btn, btnAccent } from "./SrTraceBits";

const nodeTypes = { srFile: SrCustomNode };
const edgeTypes = { srArc: SrArcEdge, srBand: SrBandEdge };

type Direction = "up" | "down";

const EDGE_LABEL: Record<string, string> = {
  control: "decides",
  call_result: "result",
  arg: "passed in",
  return: "returned",
  write: "sets",
  assign: "copied",
  constructor: "builds",
};

const KIND_LABEL: Record<string, string> = {
  param: "param",
  return: "return",
  local: "var",
  field: "field",
  global: "const/global",
  literal: "literal",
};

function kindLabel(kind: string | undefined, owner?: string | null): string {
  if (!kind) return "value";
  if (owner && (kind === "local" || kind === "param" || kind === "return")) return `${KIND_LABEL[kind] ?? kind} · method`;
  return KIND_LABEL[kind] ?? kind;
}

function cardBits(filePath: string, line: number | undefined, kind: string, name: string): { label: string; kind: string; footer: string } {
  return {
    label: name,
    kind,
    footer: `${filePath}${line ? `:${line}` : ""}`,
  };
}

/**
 * Where a value comes from (walked backward through the data-flow graph) or
 * where it goes (walked forward). Start from a variable, or from a function
 * and pick one of its inputs, outputs, or state.
 */
export default function SrLineageMap({
  functionId,
  variableId,
  onBack,
  backLabel = "Back",
}: {
  functionId?: string;
  variableId?: string;
  onBack: () => void;
  backLabel?: string;
}) {
  const dataFlow = useSyncRateStore((s) => s.dataFlow);
  const graph = useSyncRateStore((s) => s.graph);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const closeCodePreview = useSyncRateStore((s) => s.closeCodePreview);
  const selectNode = useSyncRateStore((s) => s.selectNode);
  const setSidePaneTab = useSyncRateStore((s) => s.setSidePaneTab);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const selectedNodeId = useSyncRateStore((s) => s.selectedNodeId);
  const unlocked = useSyncRateStore((s) => s.layoutUnlocked);
  const layout = useSyncRateStore((s) => s.mapLayout.lineage);
  const layoutFocus = useSyncRateStore((s) => s.layoutFocus.lineage);
  const setLayoutFocus = useSyncRateStore((s) => s.setLayoutFocus);
  const index = useMemo(() => (dataFlow ? indexDataFlow(dataFlow) : null), [dataFlow]);

  /** Map a lineage card id onto a Code Map node so the Details pane can show it. */
  const graphTargetFor = (cardId: string): string | null => {
    if (!index) return null;
    if (cardId.startsWith("lineage-fn:") || cardId.startsWith("lineage-node:")) {
      const fnId = cardId.replace(/^lineage-(?:fn|node):/, "");
      if (graph?.nodes.some((n) => n.id === fnId)) return fnId;
      const owner = index.fnsById.get(fnId);
      return codeNodeAt(graph, owner?.filePath, owner?.lineRange[0], owner?.name)?.id
        ?? fileNodeOf(graph, owner?.filePath)?.id
        ?? null;
    }
    const variable = index.varsById.get(cardId);
    if (!variable) return null;
    if (graph?.nodes.some((n) => n.id === cardId)) return cardId;
    if (variable.functionId && graph?.nodes.some((n) => n.id === variable.functionId)) return variable.functionId;
    return codeNodeAt(graph, variable.filePath, variable.line, variable.name)?.id
      ?? fileNodeOf(graph, variable.filePath)?.id
      ?? null;
  };

  const choices = useMemo(() => {
    if (!index || !functionId) return [] as Array<{ v: DataFlowVariable; group: string }>;
    const io = functionIO(index, functionId);
    if (!io) return [];
    return [
      ...io.outputs.map((v) => ({ v, group: "Output" })),
      ...io.writes.map((v) => ({ v, group: "Changes" })),
      ...io.inputs.map((v) => ({ v, group: "Input" })),
      ...io.reads.map((v) => ({ v, group: "Reads" })),
      ...io.locals.map((v) => ({ v, group: "Local" })),
    ];
  }, [index, functionId]);

  const [rootId, setRootId] = useState(variableId || "");
  const [direction, setDirection] = useState<Direction>("up");
  const [hubLimit, setHubLimit] = useState(DEFAULT_HUB_LIMIT);
  const [depthLimit, setDepthLimit] = useState(6);
  const [includeGuessed, setIncludeGuessed] = useState(true);
  const [includeDecisions, setIncludeDecisions] = useState(true);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [flow, setFlow] = useState<ReactFlowInstance | null>(null);

  useEffect(() => {
    setRootId(variableId || choices[0]?.v.id || "");
  }, [variableId, choices]);

  const isCardSelected = (id: string) =>
    id === rootId
    || id === selectedNodeId
    || (selectedNodeId ? id === `lineage-fn:${selectedNodeId}` || id === `lineage-node:${selectedNodeId}` : false);

  const root = index?.varsById.get(rootId);
  const fn = functionId ? index?.fnsById.get(functionId) : root?.functionId ? index?.fnsById.get(root.functionId) : undefined;

  const result = useMemo(() => {
    if (!index || !rootId) return null;
    if (direction === "up") return { ...lineageOf(index, rootId, { hubLimit, includeGuessed, includeDecisions }), downstream: false };
    const down = downstreamOf(index, rootId, 1500);
    const keep = new Set(down.variableIds.filter((id) => (down.depth[id] ?? 0) <= depthLimit));
    return {
      ...down,
      variableIds: down.variableIds.filter((id) => keep.has(id)),
      edges: down.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
      truncated: down.truncated || keep.size < down.variableIds.length,
      boundaries: [] as string[],
      boundaryFanOut: {} as Record<string, number>,
      downstream: true,
    };
  }, [index, rootId, direction, hubLimit, depthLimit, includeGuessed, includeDecisions]);

  const { nodes, edges } = useMemo(() => {
    if (!index || (!result && !fn && !root)) return { nodes: [] as Node[], edges: [] as Edge[] };
    if (!result) {
      const only = fn
        ? cardBits(fn.filePath, fn.lineRange[0], fn.owner ? "method" : "function", fn.owner ? `${fn.owner}.${fn.name}` : fn.name)
        : cardBits(root!.filePath, root!.line, kindLabel(root!.kind, root!.ownerClass), describeVariable(index, root!));
      const id = fn ? `lineage-node:${fn.id}` : root!.id;
      return {
        nodes: [{
          id,
          type: "srFile",
          position: moved[id] ?? { x: 0, y: 0 },
          data: { ...only, selected: isCardSelected(id), layout, generation: 0, focused: id === layoutFocus, onFocus: () => setLayoutFocus("lineage", id) },
        }] as Node[],
        edges: [] as Edge[],
      };
    }
    const maxDepth = result.variableIds.reduce((n, id) => Math.max(n, result.depth[id] ?? 0), 0);
    const boundaries = new Set(result.boundaries);
    const colOfRaw = new Map<string, number>();
    for (const id of result.variableIds) {
      const depth = result.depth[id] ?? 0;
      colOfRaw.set(id, result.downstream ? depth : maxDepth - depth);
    }
    if (root && !colOfRaw.has(root.id)) {
      colOfRaw.set(root.id, result.downstream ? 0 : maxDepth);
    }

    // Function owner cards sit one row above their values' column.
    const fnCols = new Map<string, number>();
    for (const fnId of result.functionIds) {
      const owned = result.variableIds.filter((id) => index.varsById.get(id)?.functionId === fnId);
      if (!owned.length) continue;
      if (fn && fn.id === fnId) continue;
      const depths = owned.map((id) => result.depth[id] ?? 0);
      const depth = Math.min(...depths);
      const col = result.downstream ? depth : maxDepth - depth;
      const fnNodeId = `lineage-fn:${fnId}`;
      fnCols.set(fnNodeId, col);
      colOfRaw.set(fnNodeId, col);
    }

    const anchorId = fn ? `lineage-node:${fn.id}` : "";
    if (fn) colOfRaw.set(anchorId, result.downstream ? -1 : maxDepth + 1);

    // Normalize columns so the leftmost is 0 (dendrogram rings need non-negative generations).
    const minCol = Math.min(...colOfRaw.values());
    const colOf = (id: string) => (colOfRaw.get(id) ?? 0) - minCol;
    const allIds = [...colOfRaw.keys()];
    const focusId = layoutFocus && colOfRaw.has(layoutFocus) ? layoutFocus : (fn ? anchorId : rootId);
    const spots = layoutLineageSpots(allIds, colOf, layout, focusId);

    // Function cards are sorted above variables inside layoutLineageSpots — do not
    // collapse them onto one Y (that stacked every function at the top of the column).

    const nodes: Node[] = [];
    const pushNode = (id: string, bits: { label: string; kind: string; footer: string }, extra: Record<string, unknown> = {}) => {
      const spot = spots[id] ?? { x: 0, y: 0, depth: 0 };
      nodes.push({
        id,
        type: "srFile",
        position: moved[id] ?? { x: spot.x, y: spot.y },
        data: {
          ...bits,
          layout,
          generation: spot.depth,
          angle: spot.angle,
          focused: id === layoutFocus,
          onFocus: () => setLayoutFocus("lineage", id),
          ...extra,
        },
      });
    };

    for (const id of result.variableIds) {
      const variable = index.varsById.get(id);
      const fanOut = result.boundaryFanOut[id];
      const subject = id === rootId && !fn;
      const bits = variable
        ? cardBits(
          variable.filePath,
          variable.line,
          subject
            ? (result.downstream ? "lineage from" : "lineage to")
            : boundaries.has(id)
              ? `${kindLabel(variable.kind, variable.ownerClass)} · shared`
              : kindLabel(variable.kind, variable.ownerClass),
          describeVariable(index, variable),
        )
        : { label: id, kind: "value", footer: "" };
      pushNode(id, bits, {
        selected: isCardSelected(id),
        boundary: boundaries.has(id),
        ...(fanOut ? { title: `Feeds ${fanOut} other places` } : {}),
      });
    }

    if (root && !result.variableIds.includes(root.id)) {
      pushNode(
        root.id,
        cardBits(
          root.filePath,
          root.line,
          fn ? kindLabel(root.kind, root.ownerClass) : result.downstream ? "lineage from" : "lineage to",
          describeVariable(index, root),
        ),
        { selected: isCardSelected(root.id) },
      );
    }

    for (const [fnNodeId] of fnCols) {
      const fnId = fnNodeId.slice("lineage-fn:".length);
      const ownerFn = index.fnsById.get(fnId);
      if (!ownerFn) continue;
      pushNode(
        fnNodeId,
        cardBits(ownerFn.filePath, ownerFn.lineRange[0], ownerFn.owner ? "method" : "function", ownerFn.owner ? `${ownerFn.owner}.${ownerFn.name}` : ownerFn.name),
        { group: true, selected: isCardSelected(fnNodeId) },
      );
    }

    if (fn) {
      pushNode(
        anchorId,
        cardBits(fn.filePath, fn.lineRange[0], result.downstream ? "lineage from" : "lineage to", fn.owner ? `${fn.owner}.${fn.name}` : fn.name),
        { selected: isCardSelected(anchorId) },
      );
    }

    const idSet = new Set(nodes.map((n) => n.id));
    const edges: Edge[] = result.edges
      .filter((e) => idSet.has(e.source) && idSet.has(e.target))
      .map((e, i) => {
        const look = mapEdgeLook(layout, e.source, spots[e.source], false);
        const special = e.kind === "control"
          ? { stroke: "#f59e0b", strokeDasharray: "2 3" }
          : e.heuristic ? { strokeDasharray: "4 3", opacity: 0.6 } : undefined;
        return {
          id: `l-${i}`,
          source: e.source,
          target: e.target,
          label: EDGE_LABEL[e.kind] ?? e.kind,
          type: look.type,
          data: look.data,
          style: special ? { ...look.style, ...special } : look.style,
        };
      });

    for (const [fnNodeId] of fnCols) {
      const fnId = fnNodeId.slice("lineage-fn:".length);
      const owned = result.variableIds.filter((id) => index.varsById.get(id)?.functionId === fnId);
      for (const varId of owned.slice(0, 8)) {
        if (!idSet.has(varId)) continue;
        const look = mapEdgeLook(layout, fnNodeId, spots[fnNodeId], true);
        edges.push({
          id: `fn-link-${fnId}-${varId}`,
          source: fnNodeId,
          target: varId,
          label: "owns",
          type: look.type,
          data: look.data,
          style: { ...look.style, strokeDasharray: "3 3", opacity: 0.55 },
        });
      }
    }

    if (fn && rootId && idSet.has(rootId) && idSet.has(anchorId)) {
      const look = mapEdgeLook(layout, result.downstream ? anchorId : rootId, spots[result.downstream ? anchorId : rootId], false);
      edges.push(result.downstream
        ? { id: "lineage-anchor", source: anchorId, target: rootId, label: "from this", type: look.type, data: look.data, style: look.style }
        : { id: "lineage-anchor", source: rootId, target: anchorId, label: "to this", type: look.type, data: look.data, style: look.style });
    }

    pinEdgeHandles(edges);
    spreadLanes(edges);
    return { nodes, edges };
  }, [index, result, rootId, root, fn, direction, layout, layoutFocus, moved, setLayoutFocus, selectedNodeId]);

  useEffect(() => {
    setMoved({});
    if (!flow) return;
    const timer = window.setTimeout(() => void flow.fitView({ duration: 300, padding: 0.2 }), 40);
    return () => window.clearTimeout(timer);
  }, [layout, layoutFocus, rootId, direction]);

  const title = root ? (index ? describeVariable(index, root) : root.name) : fn ? `${fn.owner ? `${fn.owner}.` : ""}${fn.name}` : functionId ?? variableId ?? "";
  const skipped = result && "skipped" in result ? (result.skipped as { otherCallSites: number; guessed: number }) : null;

  return (
    <div className="h-full min-h-[420px] flex flex-col rounded-xl border border-border-subtle overflow-hidden" data-testid="lineage-map">
      <div className="px-3 py-2 border-b border-border-subtle space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={onBack} className={btn}>{backLabel}</button>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold truncate">Lineage: {title}</h3>
            <p className="text-[11px] text-text-muted">
              {result ? `${result.variableIds.length} values · ${result.edges.length} flows` : dataFlow ? "Pick a value to trace." : "No data-flow graph for this project yet. Run Sync up."}
              {result?.truncated ? " · more are hidden (raise the limit)" : ""}
              {result?.boundaries.length ? ` · ${result.boundaries.length} shared value(s) not expanded` : ""}
              {skipped?.guessed ? ` · ${skipped.guessed} guessed link(s) skipped` : ""}
            </p>
          </div>
          {fn && (
            <button type="button" className={btn} onClick={() => openCodePreview(fn.filePath, fn.lineRange[0])}>Preview code</button>
          )}
        </div>
        <div className="flex items-center gap-3 flex-wrap text-[11px] text-text-secondary">
          {choices.length > 0 && (
            <label className="flex items-center gap-1.5">
              Value
              <select
                value={rootId}
                onChange={(e) => setRootId(e.target.value)}
                className="rounded-md border border-border-subtle bg-elevated px-1.5 py-0.5 text-[11px] max-w-[220px]"
              >
                {choices.map(({ v, group }) => (
                  <option key={v.id} value={v.id}>{group}: {v.kind === "return" ? "returned value" : v.name}</option>
                ))}
              </select>
            </label>
          )}
          <div className="flex items-center gap-1">
            <button type="button" className={direction === "up" ? btnAccent : btn} onClick={() => setDirection("up")} title="Walk backward: what this value is made from">Comes from</button>
            <button type="button" className={direction === "down" ? btnAccent : btn} onClick={() => setDirection("down")} title="Walk forward: what uses this value">Goes to</button>
          </div>
          {direction === "up" ? (
            <label className="flex items-center gap-1.5" title="A value that feeds more than this many unrelated places is shown as shared and not expanded. Higher shows more relations; 0 turns this off.">
              Hub limit
              <input type="range" min={0} max={30} value={hubLimit} onChange={(e) => setHubLimit(Number(e.target.value))} data-testid="lineage-hub" />
              <span className="font-mono w-8">{hubLimit === 0 ? "off" : hubLimit}</span>
            </label>
          ) : (
            <label className="flex items-center gap-1.5" title="How many hops forward to follow.">
              Depth
              <input type="range" min={1} max={20} value={depthLimit} onChange={(e) => setDepthLimit(Number(e.target.value))} />
              <span className="font-mono w-6">{depthLimit}</span>
            </label>
          )}
          {direction === "up" && (
            <label className="flex items-center gap-1" title="Follow calls that were matched only by name (dashed lines)">
              <input type="checkbox" checked={includeGuessed} onChange={(e) => setIncludeGuessed(e.target.checked)} />
              Include guessed links
            </label>
          )}
          {direction === "up" && (
            <label className="flex items-center gap-1" title="Also show the values an if, loop, or switch checks before it changes this value (orange dotted lines)">
              <input type="checkbox" checked={includeDecisions} onChange={(e) => setIncludeDecisions(e.target.checked)} data-testid="lineage-decisions" />
              Include decisions
            </label>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-[360px]">
        {nodes.length === 0 ? (
          <p className="p-4 text-xs text-text-muted">Nothing to trace here. A data-flow scan (Sync up) adds variables.</p>
        ) : (
          <ReactFlow
            key={`${rootId}:${direction}`}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={setFlow}
            fitView
            minZoom={0.1}
            nodesConnectable={false}
            nodesDraggable={unlocked}
            onNodeClick={(_, node) => {
              const target = graphTargetFor(node.id);
              if (!target) return;
              closeCodePreview();
              showSummary(false);
              setSidePaneTab("details");
              selectNode(target);
            }}
            onNodeDoubleClick={(_, node) => {
              if (node.id.startsWith("lineage-fn:") || node.id.startsWith("lineage-node:")) return;
              setRootId(node.id);
            }}
            onNodeDragStop={(_event, node) => {
              if (!unlocked) return;
              setMoved((cur) => ({ ...cur, [node.id]: node.position }));
            }}
          >
            <Background gap={20} color="rgba(61,155,253,0.08)" />
            <SrMapControls tree="lineage" />
          </ReactFlow>
        )}
      </div>
      <div className="px-3 py-1 border-t border-border-subtle text-[10px] text-text-muted">
        {unlocked
          ? "Layout unlocked: drag nodes freely, or tap a layout icon to snap them back. "
          : "Unlock the layout (lock icon) to drag nodes, or tap a layout icon to rearrange. "}
        Click a card for its Details. Double-click a value to trace from it. Use Preview code for the source. Dashed boxes are shared values the walk stopped at. Orange dotted lines mean "decides": an if or loop checked that value.
      </div>
    </div>
  );
}
