import type { CSSProperties } from "react";

/** Generation colors and the "what is this node connected to" highlight shared by every map. */

export interface GenerationSwatch {
  border: string;
  bg: string;
  strong: string;
}

export const GENERATION_SWATCHES: GenerationSwatch[] = [
  { border: "#38bdf8", bg: "rgba(56,189,248,0.18)", strong: "rgba(56,189,248,0.40)" },
  { border: "#34d399", bg: "rgba(52,211,153,0.18)", strong: "rgba(52,211,153,0.40)" },
  { border: "#fbbf24", bg: "rgba(251,191,36,0.20)", strong: "rgba(251,191,36,0.42)" },
  { border: "#c084fc", bg: "rgba(192,132,252,0.20)", strong: "rgba(192,132,252,0.42)" },
  { border: "#fb7185", bg: "rgba(251,113,133,0.18)", strong: "rgba(251,113,133,0.40)" },
  { border: "#22d3ee", bg: "rgba(34,211,238,0.18)", strong: "rgba(34,211,238,0.40)" },
];

export function generationSwatch(depth: number): GenerationSwatch {
  const n = GENERATION_SWATCHES.length;
  const index = ((depth % n) + n) % n;
  return GENERATION_SWATCHES[index];
}

/** Link color follows the parent's generation, with a slight change per parent so two parents on one ring stay apart. */
export function linkColor(depth: number, sourceId: string): string {
  const border = generationSwatch(depth).border;
  let hash = 0;
  for (let i = 0; i < sourceId.length; i++) hash = (hash * 33 + sourceId.charCodeAt(i)) >>> 0;
  const alpha = ["", "ee", "bb"][hash % 3];
  return alpha ? `${border}${alpha}` : border;
}

export function mapEdgeLook(
  layout: string,
  sourceId: string,
  spot: { depth: number; originX?: number; originY?: number } | undefined,
  cross: boolean,
): { type?: "srArc" | "srBand"; style: CSSProperties; data: Record<string, unknown> } {
  const curved = layout === "dendrogram" || layout === "alluvial";
  const depth = spot?.depth ?? 0;
  return {
    type: layout === "dendrogram" ? "srArc" : layout === "alluvial" ? "srBand" : undefined,
    style: {
      stroke: curved ? linkColor(depth, sourceId) : "rgba(148,163,184,0.55)",
      strokeWidth: cross ? 1.25 : 2.25,
      opacity: curved && cross ? 0.35 : 0.92,
      strokeDasharray: cross ? "5 4" : undefined,
    },
    data: {
      originX: spot?.originX ?? 0,
      originY: spot?.originY ?? 0,
      color: linkColor(depth, sourceId),
    },
  };
}

/** Pin every link to the shared mid-side handles so entry and exit stay on one point per node. */
export function pinEdgeHandles<E extends { sourceHandle?: string | null; targetHandle?: string | null }>(edges: E[]): void {
  for (const edge of edges) {
    edge.sourceHandle = "out";
    edge.targetHandle = "in";
  }
}

/** Give each link that leaves the same node its own lane so the curves do not sit on one path. */
export function spreadLanes<E extends { source: string; data?: object }>(edges: E[]): void {
  const groups = new Map<string, E[]>();
  for (const edge of edges) {
    const list = groups.get(edge.source) ?? [];
    list.push(edge);
    groups.set(edge.source, list);
  }
  for (const list of groups.values()) {
    list.forEach((edge, lane) => {
      edge.data = { ...(edge.data ?? {}), lane, lanes: list.length };
    });
  }
}

/** Dim everything that is not directly linked to the selected node, on every layout. */
export function applySelection<N extends { id: string; data: object }, E extends { source: string; target: string; style?: CSSProperties }>(
  nodes: N[],
  edges: E[],
  selectedId: string | null,
): void {
  if (!selectedId) return;
  const linked = new Set<string>([selectedId]);
  for (const edge of edges) {
    if (edge.source === selectedId || edge.target === selectedId) {
      linked.add(edge.source);
      linked.add(edge.target);
    }
  }
  for (const node of nodes) {
    const on = linked.has(node.id);
    Object.assign(node.data, { dim: !on, linked: on && node.id !== selectedId });
  }
  for (const edge of edges) {
    const hot = edge.source === selectedId || edge.target === selectedId;
    edge.style = { ...edge.style, opacity: hot ? 1 : 0.07, strokeWidth: hot ? 3 : 1 };
  }
}
