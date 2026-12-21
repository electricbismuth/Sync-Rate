import type { MapLayout } from "./srCodeTree";

const COL = 250;
const ROW = 110;
const ALLUVIAL_COL = 360;
const RING = 280;

export interface LineageSpot {
  x: number;
  y: number;
  depth: number;
  angle?: number;
  originX?: number;
  originY?: number;
}

function isFunctionCard(id: string): boolean {
  return id.startsWith("lineage-fn:") || id.startsWith("lineage-node:");
}

/**
 * Place lineage nodes by the same layout styles as Code Map / Flows.
 * `col` is the generation column already computed for the walk (0 = start side).
 * Function cards sort above variables in each column so they do not share one Y.
 */
export function layoutLineageSpots(
  ids: string[],
  colOf: (id: string) => number,
  mode: MapLayout,
  focusId?: string | null,
): Record<string, LineageSpot> {
  const columns = new Map<number, string[]>();
  for (const id of ids) {
    const col = colOf(id);
    const list = columns.get(col) ?? [];
    list.push(id);
    columns.set(col, list);
  }
  for (const [, ring] of columns) {
    ring.sort((a, b) => {
      const rank = (id: string) => (isFunctionCard(id) ? 0 : 1);
      return rank(a) - rank(b) || a.localeCompare(b);
    });
  }
  const cols = [...columns.keys()].sort((a, b) => a - b);
  const focus = focusId && ids.includes(focusId) ? focusId : null;

  if (mode === "dendrogram") {
    const originX = 0;
    const originY = 0;
    const pos: Record<string, LineageSpot> = {};
    const focusCol = focus ? colOf(focus) : 0;
    for (const col of cols) {
      const ring = columns.get(col) ?? [];
      const radius = Math.abs(col - focusCol) * RING || (ring.length > 1 ? RING * 0.35 : 0);
      ring.forEach((id, i) => {
        const angle = ring.length <= 1 ? -Math.PI / 2 : (i / ring.length) * Math.PI * 2 - Math.PI / 2;
        pos[id] = {
          x: originX + Math.cos(angle) * radius,
          y: originY + Math.sin(angle) * radius,
          depth: Math.abs(col - focusCol),
          angle,
          originX,
          originY,
        };
      });
    }
    if (focus && pos[focus]) {
      pos[focus] = { x: originX, y: originY, depth: 0, angle: -Math.PI / 2, originX, originY };
    }
    return pos;
  }

  const across = mode === "top-down" ? COL : ROW;
  const down = mode === "alluvial" ? ALLUVIAL_COL : mode === "top-down" ? ROW * 1.6 : COL;
  const pos: Record<string, LineageSpot> = {};
  for (const col of cols) {
    const ring = columns.get(col) ?? [];
    ring.forEach((id, row) => {
      const depth = col;
      pos[id] = mode === "top-down"
        ? { x: row * across, y: depth * down, depth }
        : { x: depth * down, y: row * across, depth };
    });
  }

  if (focus && pos[focus] && mode === "alluvial") {
    // Pull the focus column to the vertical middle of the tallest column.
    const focusCol = colOf(focus);
    const tallest = Math.max(1, ...cols.map((c) => (columns.get(c) ?? []).length));
    const targetY = ((tallest - 1) * ROW) / 2;
    const shift = targetY - pos[focus].y;
    for (const id of columns.get(focusCol) ?? []) {
      pos[id] = { ...pos[id], y: pos[id].y + shift };
    }
  }

  return pos;
}
