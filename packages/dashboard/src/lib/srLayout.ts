/** Place graph nodes so an edge usually travels left to right, then top to bottom. */

export interface LaidOut {
  x: number;
  y: number;
}

const COL = 260;
const ROW = 120;

export function layoutByDepth(
  ids: string[],
  edges: Array<{ source: string; target: string }>,
): Record<string, LaidOut> {
  const depth = new Map(ids.map((id) => [id, 0]));
  const idSet = new Set(ids);
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const edge of edges) {
      if (!idSet.has(edge.source) || !idSet.has(edge.target) || edge.source === edge.target) continue;
      const next = (depth.get(edge.source) ?? 0) + 1;
      if (next > (depth.get(edge.target) ?? 0) && next < ids.length) {
        depth.set(edge.target, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const columns = new Map<number, string[]>();
  for (const id of [...ids].sort()) {
    const col = depth.get(id) ?? 0;
    const bucket = columns.get(col) ?? [];
    bucket.push(id);
    columns.set(col, bucket);
  }
  const pos: Record<string, LaidOut> = {};
  for (const [col, bucket] of columns) {
    bucket.forEach((id, row) => {
      pos[id] = { x: col * COL, y: row * ROW };
    });
  }
  return pos;
}

/** Domains on the left, their flows beside them, and each flow's steps in order. */
export function layoutFlows(
  nodes: Array<{ id: string; type: string }>,
  edges: Array<{ source: string; target: string; type: string }>,
): Record<string, LaidOut> {
  const byType = (type: string) => nodes.filter((n) => n.type === type);
  const domains = byType("domain");
  const flows = byType("flow");
  const steps = byType("step");
  if (!domains.length && !flows.length) {
    return layoutByDepth(nodes.map((n) => n.id), edges);
  }
  const children = (id: string, type: string) =>
    edges.filter((e) => e.source === id && e.type === type).map((e) => e.target);
  const pos: Record<string, LaidOut> = {};
  let y = 0;
  const placeFlow = (flowId: string, rowY: number) => {
    pos[flowId] = { x: COL, y: rowY };
    let stepY = rowY;
    const seen = new Set<string>();
    let cursor = children(flowId, "flow_step")[0];
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      pos[cursor] = { x: COL * 2, y: stepY };
      stepY += ROW;
      const next = edges.find((e) => e.source === cursor && e.type === "flow_step" && steps.some((s) => s.id === e.target));
      cursor = next?.target ?? "";
    }
    for (const step of steps.filter((s) => !pos[s.id] && edges.some((e) => e.target === s.id && e.source === flowId))) {
      pos[step.id] = { x: COL * 2, y: stepY };
      stepY += ROW;
    }
    return Math.max(rowY + ROW, stepY);
  };
  const roots = domains.length ? domains : flows;
  for (const root of roots) {
    if (root.type === "domain") pos[root.id] = { x: 0, y };
    const flowIds = root.type === "domain" ? children(root.id, "contains_flow") : [root.id];
    let block = y;
    for (const flowId of flowIds) {
      if (!flows.some((f) => f.id === flowId) && root.type === "domain") continue;
      block = placeFlow(flowId, block);
    }
    y = Math.max(y + ROW, block) + 40;
  }
  let stray = 0;
  for (const node of nodes) {
    if (pos[node.id]) continue;
    pos[node.id] = { x: COL * 3, y: stray };
    stray += ROW;
  }
  return pos;
}
