import { useEffect, useMemo, useState } from "react";
import { Background, ReactFlow, type Edge, type Node, type ReactFlowInstance } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { changeMarks, withProposals } from "@sync-rate/schema/changes";
import { ancestorsOf, buildFlowTree, layoutTree, liftEdges, visibleIds } from "../lib/srCodeTree";
import { applySelection, mapEdgeLook, pinEdgeHandles, spreadLanes } from "../lib/srMapStyle";
import { toMark } from "../lib/srMarks";
import { useSyncRateStore } from "../syncRateStore";
import { SrArcEdge, SrBandEdge } from "./SrArcEdge";
import SrFlowNode from "./SrFlowNode";
import SrMapControls from "./SrMapControls";
import { btn } from "./SrTraceBits";

const nodeTypes = { srFlow: SrFlowNode };
const edgeTypes = { srArc: SrArcEdge, srBand: SrBandEdge };

/** Flows as a grouped tree: domains, then flows, then each flow's steps in order. */
export default function SrFlowsView() {
  const baseGraph = useSyncRateStore((s) => s.domainGraph);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const selectNode = useSyncRateStore((s) => s.selectNode);
  const selectedNodeId = useSyncRateStore((s) => s.selectedNodeId);
  const unlocked = useSyncRateStore((s) => s.layoutUnlocked);
  const viewFocus = useSyncRateStore((s) => s.viewFocus);
  const expandedList = useSyncRateStore((s) => s.flowsExpanded);
  const toggleExpanded = useSyncRateStore((s) => s.toggleExpanded);
  const setExpanded = useSyncRateStore((s) => s.setExpanded);
  const layout = useSyncRateStore((s) => s.mapLayout.flows);
  const layoutFocus = useSyncRateStore((s) => s.layoutFocus.flows);
  const setLayoutFocus = useSyncRateStore((s) => s.setLayoutFocus);
  const [flow, setFlow] = useState<ReactFlowInstance | null>(null);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});

  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const domainGraph = useMemo(() => withProposals("flows", baseGraph, changes, projectName), [baseGraph, changes, projectName]);
  const tree = useMemo(() => (domainGraph ? buildFlowTree(domainGraph) : null), [domainGraph]);
  const marks = useMemo(() => changeMarks(changes, "flows"), [changes]);
  const expanded = useMemo(() => new Set(expandedList), [expandedList]);
  const focusId = viewFocus?.view === "flows" ? viewFocus.id : null;

  useEffect(() => {
    if (!tree || !focusId) return;
    const need = ancestorsOf(tree, focusId).filter((id) => !expanded.has(id));
    if (need.length) setExpanded("flows", [...expandedList, ...need]);
  }, [tree, viewFocus]);

  const { nodes, edges } = useMemo(() => {
    if (!tree || !domainGraph) return { nodes: [] as Node[], edges: [] as Edge[] };
    const shown = visibleIds(tree, expanded);
    const pos = layoutTree(tree, shown, (item) => item.type === "flow" && layout !== "dendrogram" && layout !== "alluvial", layout, layoutFocus);
    const shownSet = new Set(shown);
    const nodes: Node[] = shown.map((id) => {
      const item = tree.items.get(id)!;
      const parent = item.parent ? tree.items.get(item.parent) : undefined;
      const order = item.type === "step" && parent?.type === "flow" ? parent.children.indexOf(id) + 1 : undefined;
      return {
        id,
        type: "srFlow",
        position: moved[id] ?? pos[id] ?? { x: 0, y: 0 },
        data: {
          label: item.label,
          summary: item.summary,
          kind: item.type,
          order,
          childCount: item.children.length,
          expanded: expanded.has(id),
          onToggle: () => toggleExpanded("flows", id),
          mark: toMark(marks.get(id)),
          layout,
          generation: pos[id]?.depth ?? 0,
          angle: pos[id]?.angle,
          focused: id === layoutFocus,
          onFocus: () => setLayoutFocus("flows", id),
        },
        selected: id === selectedNodeId,
      };
    });
    const treeEdges: Edge[] = [];
    for (const id of shown) {
      const item = tree.items.get(id)!;
      if (!item.parent || !shownSet.has(item.parent)) continue;
      const parent = tree.items.get(item.parent)!;
      if (parent.type === "flow") {
        const i = parent.children.indexOf(id);
        const prev = i > 0 ? parent.children[i - 1] : parent.id;
        if (shownSet.has(prev)) {
          const look = mapEdgeLook(layout, prev, pos[prev], false);
          treeEdges.push({ id: `t-${id}`, source: prev, target: id, label: i === 0 ? "starts" : undefined, type: look.type, data: look.data, style: look.style });
        }
      } else {
        const look = mapEdgeLook(layout, parent.id, pos[parent.id], false);
        treeEdges.push({ id: `t-${id}`, source: parent.id, target: id, type: look.type, data: look.data, style: look.style });
      }
    }
    const stepPairs = new Set(treeEdges.map((e) => `${e.source}\u0000${e.target}`));
    const lifted = liftEdges(tree, domainGraph.edges, shownSet)
      .filter((e) => !stepPairs.has(`${e.source}\u0000${e.target}`))
      .map((e, i): Edge => {
        const look = mapEdgeLook(layout, e.source, pos[e.source], true);
        return {
          id: `x-${i}`,
          source: e.source,
          target: e.target,
          type: look.type,
          data: look.data,
          label: e.count > 1 ? `${e.types.join(", ")} ×${e.count}` : e.types[0],
          style: look.style,
        };
      });
    const edges = [...treeEdges, ...lifted];
    pinEdgeHandles(edges);
    spreadLanes(edges);
    applySelection(nodes, edges, selectedNodeId);
    return { nodes, edges };
  }, [tree, domainGraph, expanded, selectedNodeId, moved, marks, toggleExpanded, layout, layoutFocus, setLayoutFocus]);

  useEffect(() => {
    setMoved({});
    if (!flow) return;
    const timer = window.setTimeout(() => void flow.fitView({ duration: 300, padding: 0.15 }), 40);
    return () => window.clearTimeout(timer);
  }, [layout, layoutFocus]);

  useEffect(() => {
    if (!flow || !focusId) return;
    const timer = window.setTimeout(() => {
      const node = flow.getNode(focusId);
      if (node) void flow.setCenter(node.position.x + 100, node.position.y + 40, { zoom: 1.15, duration: 400 });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [flow, viewFocus, nodes.length]);

  if (!domainGraph || !tree) {
    return (
      <div className="h-full flex items-center justify-center text-text-muted text-sm px-8 text-center">
        No Flows yet. After code-first sync, ask the agent to build journey flows.
      </div>
    );
  }

  return (
    <div className="h-full w-full relative" data-testid="flows-map">
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <button type="button" className={btn} onClick={() => setExpanded("flows", [...tree.items.values()].filter((i) => i.children.length).map((i) => i.id))}>Expand all</button>
        <button type="button" className={btn} onClick={() => { setExpanded("flows", []); setMoved({}); }}>Collapse all</button>
      </div>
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
        onNodeClick={(_, node) => selectNode(node.id)}
        onNodeDoubleClick={(_, node) => toggleExpanded("flows", node.id)}
        onPaneClick={() => selectNode(null)}
        onNodeDragStop={(_event, node) => {
          if (!unlocked) return;
          setMoved((cur) => ({ ...cur, [node.id]: node.position }));
        }}
      >
        <Background gap={24} color="rgba(255,107,74,0.08)" />
        <SrMapControls tree="flows" />
      </ReactFlow>
    </div>
  );
}
