import { useEffect, useMemo, useState } from "react";
import {
  Background,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { changeMarks, withProposals } from "@sync-rate/schema/changes";
import { ancestorsOf, buildCodeTree, layoutTree, liftEdges, shownParent, visibleIds, type TreeItem } from "../lib/srCodeTree";
import { applySelection, mapEdgeLook, pinEdgeHandles, spreadLanes } from "../lib/srMapStyle";
import { toMark } from "../lib/srMarks";
import { useSyncRateStore } from "../syncRateStore";
import { SrArcEdge, SrBandEdge } from "./SrArcEdge";
import SrCustomNode from "./SrCustomNode";
import SrMapControls from "./SrMapControls";
import { btn } from "./SrTraceBits";

const nodeTypes = { srFile: SrCustomNode };
const edgeTypes = { srArc: SrArcEdge, srBand: SrBandEdge };

const VAR_KINDS = new Set(["param", "local", "field", "global", "return"]);

type CodeMapKind = "file" | "class" | "function" | "variable";

const KIND_TOGGLES: Array<{ id: CodeMapKind; label: string; plural: string }> = [
  { id: "file", label: "file", plural: "files" },
  { id: "class", label: "class", plural: "classes" },
  { id: "function", label: "function", plural: "functions" },
  { id: "variable", label: "variable", plural: "variables" },
];

/** Default Code Map kinds: files, classes, and functions. Variables stay off until toggled on. */
const DEFAULT_KINDS: Record<CodeMapKind, boolean> = {
  file: true,
  class: true,
  function: true,
  variable: false,
};

function mapKind(item: TreeItem): string {
  const tags = item.node?.tags ?? [];
  if (item.type === "group") return "group";
  if (item.type === "class" && (tags[0] === "interface" || tags[0] === "enum")) return tags[0];
  if (item.type === "function" && tags.includes("method")) return "method";
  if (item.type === "variable") return tags.find((tag) => VAR_KINDS.has(tag)) ?? "variable";
  return item.type;
}

function childSummary(item: TreeItem, items: Map<string, TreeItem>): string {
  const counts = new Map<string, number>();
  for (const c of item.children) {
    const t = items.get(c)!.type;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const word = (t: string, n: number) => `${n} ${t === "class" ? (n === 1 ? "class" : "classes") : `${t}${n === 1 ? "" : "s"}`}`;
  return [...counts.entries()].map(([t, n]) => word(t, n)).join(", ");
}

/** Code Map as a grouped tree: domains, then files, then classes and functions, then variables. */
export default function SrCodeMapView() {
  const baseGraph = useSyncRateStore((s) => s.graph);
  const domainGraph = useSyncRateStore((s) => s.domainGraph);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const selectedNodeId = useSyncRateStore((s) => s.selectedNodeId);
  const selectNode = useSyncRateStore((s) => s.selectNode);
  const unlocked = useSyncRateStore((s) => s.layoutUnlocked);
  const mapFocus = useSyncRateStore((s) => s.mapFocus);
  const mapFilter = useSyncRateStore((s) => s.mapFilter);
  const clearMapFilter = useSyncRateStore((s) => s.clearMapFilter);
  const expandedList = useSyncRateStore((s) => s.codeMapExpanded);
  const toggleExpanded = useSyncRateStore((s) => s.toggleExpanded);
  const setExpanded = useSyncRateStore((s) => s.setExpanded);
  const layout = useSyncRateStore((s) => s.mapLayout["code-map"]);
  const layoutFocus = useSyncRateStore((s) => s.layoutFocus["code-map"]);
  const setLayoutFocus = useSyncRateStore((s) => s.setLayoutFocus);
  const [flow, setFlow] = useState<ReactFlowInstance | null>(null);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [kinds, setKinds] = useState(DEFAULT_KINDS);

  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const graph = useMemo(() => withProposals("code-map", baseGraph, changes, projectName), [baseGraph, changes, projectName]);
  const tree = useMemo(() => (graph ? buildCodeTree(graph, domainGraph) : null), [graph, domainGraph]);
  const marks = useMemo(() => changeMarks(changes, "code-map"), [changes]);
  const expanded = useMemo(() => new Set(expandedList), [expandedList]);
  const allowedTypes = useMemo(() => new Set(KIND_TOGGLES.filter((k) => kinds[k.id]).map((k) => k.id)), [kinds]);
  const kindCounts = useMemo(() => {
    const counts: Record<CodeMapKind, number> = { file: 0, class: 0, function: 0, variable: 0 };
    if (!graph) return counts;
    for (const n of graph.nodes) {
      if (n.type in counts) counts[n.type as CodeMapKind] += 1;
    }
    return counts;
  }, [graph]);

  useEffect(() => {
    if (!tree || !mapFocus) return;
    const need = ancestorsOf(tree, mapFocus.id).filter((id) => !expanded.has(id));
    if (need.length) setExpanded("code-map", [...expandedList, ...need]);
  }, [tree, mapFocus]);

  const changedInside = useMemo(() => {
    const out = new Map<string, number>();
    if (!tree) return out;
    for (const id of marks.keys()) for (const a of ancestorsOf(tree, id)) out.set(a, (out.get(a) ?? 0) + 1);
    return out;
  }, [tree, marks]);

  const { nodes, edges } = useMemo(() => {
    if (!tree || !graph) return { nodes: [] as Node[], edges: [] as Edge[] };
    const only = mapFilter ? new Set(mapFilter.nodeIds) : null;
    const shown = visibleIds(tree, expanded, only, allowedTypes);
    const pos = layoutTree(tree, shown, undefined, layout, layoutFocus);
    const shownSet = new Set(shown);
    const nodes: Node[] = shown.map((id) => {
      const item = tree.items.get(id)!;
      const isOpen = only ? true : expanded.has(id);
      const inside = changedInside.get(id);
      const summary = item.synthetic || (item.children.length && !isOpen)
        ? [childSummary(item, tree.items), inside ? `${inside} change(s) inside` : ""].filter(Boolean).join(" · ")
        : item.summary;
      return {
        id,
        type: "srFile",
        position: moved[id] ?? pos[id] ?? { x: 0, y: 0 },
        data: {
          label: item.label,
          kind: mapKind(item),
          summary,
          selected: id === selectedNodeId,
          group: item.synthetic,
          childCount: item.children.length,
          expanded: isOpen,
          onToggle: only ? undefined : () => toggleExpanded("code-map", id),
          mark: toMark(marks.get(id)),
          layout,
          generation: pos[id]?.depth ?? 0,
          angle: pos[id]?.angle,
          focused: id === layoutFocus,
          onFocus: () => setLayoutFocus("code-map", id),
        },
        selected: id === selectedNodeId,
      };
    });
    const treeEdges: Edge[] = shown.flatMap((id) => {
      const parent = shownParent(tree, id, shownSet);
      if (!parent) return [];
      const look = mapEdgeLook(layout, parent, pos[parent], false);
      return [{
        id: `t-${id}`,
        source: parent,
        target: id,
        type: look.type,
        data: look.data,
        style: look.style,
      }];
    });
    const lifted = liftEdges(tree, graph.edges, shownSet).map((e, i): Edge => {
      const look = mapEdgeLook(layout, e.source, pos[e.source], true);
      return {
        id: `x-${i}`,
        source: e.source,
        target: e.target,
        type: look.type,
        data: look.data,
        label: e.count > 1 ? `${e.types.join(", ")} ×${e.count}` : e.types[0],
        animated: e.types.includes("imports"),
        style: { ...look.style, strokeWidth: Math.min(1 + Math.log2(e.count), 5) },
      };
    });
    const edges = [...treeEdges, ...lifted];
    pinEdgeHandles(edges);
    spreadLanes(edges);
    applySelection(nodes, edges, selectedNodeId);
    return { nodes, edges };
  }, [tree, graph, expanded, mapFilter, selectedNodeId, moved, marks, changedInside, toggleExpanded, layout, layoutFocus, setLayoutFocus, allowedTypes]);

  useEffect(() => {
    setMoved({});
    if (!flow) return;
    const timer = window.setTimeout(() => void flow.fitView({ duration: 300, padding: 0.15 }), 40);
    return () => window.clearTimeout(timer);
  }, [layout, layoutFocus, allowedTypes]);

  const toggleKind = (id: CodeMapKind) => {
    setKinds((cur) => {
      const next = { ...cur, [id]: !cur[id] };
      // Keep at least one kind on so the map does not go blank.
      if (!KIND_TOGGLES.some((k) => next[k.id])) return cur;
      return next;
    });
  };

  useEffect(() => {
    if (!flow || !mapFocus) return;
    const timer = window.setTimeout(() => {
      const node = flow.getNode(mapFocus.id);
      if (node) void flow.setCenter(node.position.x + 100, node.position.y + 36, { zoom: 1.15, duration: 400 });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [flow, mapFocus, nodes.length]);

  useEffect(() => {
    if (!flow || !mapFilter) return;
    const timer = window.setTimeout(() => void flow.fitView({ duration: 300, padding: 0.25 }), 40);
    return () => window.clearTimeout(timer);
  }, [flow, mapFilter, nodes.length]);

  if (!graph || !tree) {
    return <div className="h-full flex items-center justify-center text-text-muted text-sm">No Code Map yet. Run a code-first sync.</div>;
  }

  const expandLevel = () => {
    const next = new Set(expandedList);
    for (const n of nodes) {
      const item = tree.items.get(n.id);
      if (item?.children.length && (item.synthetic || item.type === "file")) next.add(n.id);
    }
    setExpanded("code-map", [...next]);
  };

  return (
    <div className="h-full w-full relative" data-testid="code-map">
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <button type="button" className={btn} onClick={expandLevel} title="Open the next level of every group on screen">Expand next level</button>
        <button type="button" className={btn} onClick={() => { setExpanded("code-map", []); setMoved({}); }}>Collapse all</button>
        <div className="rounded-lg border border-border-subtle bg-surface/95 px-1.5 py-1 text-[11px] shadow flex items-center gap-0.5" data-testid="code-map-kinds">
          {KIND_TOGGLES.map((k, i) => {
            const on = kinds[k.id];
            const count = kindCounts[k.id];
            const word = count === 1 ? k.label : k.plural;
            return (
              <span key={k.id} className="flex items-center">
                {i > 0 && <span className="text-text-muted px-0.5">·</span>}
                <button
                  type="button"
                  onClick={() => toggleKind(k.id)}
                  aria-pressed={on}
                  title={on ? `Hide ${k.plural} on the map` : `Show ${k.plural} on the map`}
                  className={`rounded-md px-1.5 py-0.5 transition-colors ${
                    on ? "text-text-primary bg-accent/15 hover:bg-accent/25" : "text-text-muted line-through decoration-text-muted/60 hover:bg-elevated"
                  }`}
                  data-testid={`code-map-kind-${k.id}`}
                >
                  {count} {word}
                </button>
              </span>
            );
          })}
        </div>
      </div>
      {mapFilter && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 rounded-lg border border-border-subtle bg-surface/95 px-3 py-1.5 text-xs shadow" data-testid="code-map-query">
          <span>Query: {mapFilter.label}</span>
          <span className="text-text-muted">{mapFilter.nodeIds.length} nodes</span>
          <button type="button" className="text-accent" onClick={() => clearMapFilter()}>Show all</button>
        </div>
      )}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={setFlow}
        fitView
        minZoom={0.05}
        nodesConnectable={false}
        nodesDraggable={unlocked}
        onNodeClick={(_, node) => {
          const item = tree.items.get(node.id);
          if (item?.synthetic) toggleExpanded("code-map", node.id);
          else selectNode(node.id);
        }}
        onNodeDoubleClick={(_, node) => toggleExpanded("code-map", node.id)}
        onPaneClick={() => selectNode(null)}
        onNodeDragStop={(_event, node) => {
          if (!unlocked) return;
          setMoved((cur) => ({ ...cur, [node.id]: node.position }));
        }}
      >
        <Background gap={20} color="rgba(61,155,253,0.08)" />
        <SrMapControls tree="code-map" />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}
