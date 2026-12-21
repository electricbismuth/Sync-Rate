/**
 * Grouped trees for the Code Map and Flows views. The Code Map starts at
 * functional domains (from Flows when they exist, else folder layers), then
 * files, then classes and functions, then variables. Flows start at domains,
 * then flows, then the ordered steps of each flow.
 */
import type { GraphEdge, GraphNode, KnowledgeGraph } from "@sync-rate/schema/types";

export interface TreeItem {
  id: string;
  label: string;
  /** Node type, or "domain" / "group" for synthetic groups. */
  type: string;
  parent: string | null;
  children: string[];
  node?: GraphNode;
  /** All nodes below this one. */
  descendants: number;
  synthetic: boolean;
  summary?: string;
}

export interface Tree {
  items: Map<string, TreeItem>;
  roots: string[];
}

const TYPE_ORDER: Record<string, number> = { domain: 0, group: 0, module: 1, file: 2, class: 3, function: 4, variable: 5, flow: 6, step: 7 };

function sortIds(items: Map<string, TreeItem>, ids: string[]): string[] {
  return ids.sort((a, b) => {
    const x = items.get(a)!;
    const y = items.get(b)!;
    return (TYPE_ORDER[x.type] ?? 9) - (TYPE_ORDER[y.type] ?? 9) || x.label.localeCompare(y.label);
  });
}

function countDescendants(items: Map<string, TreeItem>, id: string): number {
  const item = items.get(id)!;
  item.descendants = item.children.reduce((n, c) => n + 1 + countDescendants(items, c), 0);
  return item.descendants;
}

/** File id -> domain id, from domain -> flow -> step -> file links in the Flows map. */
export function domainOfFiles(domainGraph: KnowledgeGraph | null, fileIds: Set<string>): Map<string, string> {
  const out = new Map<string, string>();
  if (!domainGraph) return out;
  const outgoing = new Map<string, GraphEdge[]>();
  for (const e of domainGraph.edges) (outgoing.get(e.source) ?? outgoing.set(e.source, []).get(e.source)!).push(e);
  const votes = new Map<string, Map<string, number>>();
  for (const domain of domainGraph.nodes.filter((n) => n.type === "domain")) {
    const seen = new Set<string>([domain.id]);
    const queue = [domain.id];
    while (queue.length) {
      const id = queue.shift()!;
      for (const e of outgoing.get(id) ?? []) {
        if (fileIds.has(e.target)) {
          const v = votes.get(e.target) ?? new Map<string, number>();
          v.set(domain.id, (v.get(domain.id) ?? 0) + 1);
          votes.set(e.target, v);
          continue;
        }
        if (seen.has(e.target) || e.type === "cross_domain") continue;
        seen.add(e.target);
        queue.push(e.target);
      }
    }
  }
  for (const [file, v] of votes) out.set(file, [...v.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return out;
}

export function buildCodeTree(graph: KnowledgeGraph, domainGraph: KnowledgeGraph | null): Tree {
  const items = new Map<string, TreeItem>();
  for (const n of graph.nodes) {
    items.set(n.id, { id: n.id, label: n.name, type: n.type, parent: null, children: [], node: n, descendants: 0, synthetic: false, summary: n.summary });
  }
  for (const e of graph.edges) {
    if (e.type !== "contains" || e.source === e.target) continue;
    const child = items.get(e.target);
    const parent = items.get(e.source);
    if (!child || !parent || child.parent) continue;
    let up: TreeItem | undefined = parent;
    let loop = false;
    while (up) {
      if (up.id === child.id) loop = true;
      up = up.parent ? items.get(up.parent) : undefined;
      if (loop) break;
    }
    if (loop) continue;
    child.parent = parent.id;
    parent.children.push(child.id);
  }

  const tops = [...items.values()].filter((i) => !i.parent && !i.synthetic).map((i) => i.id);
  const fileIds = new Set(tops.filter((id) => items.get(id)!.type === "file"));
  const domainOf = domainOfFiles(domainGraph, fileIds);
  const domainName = new Map((domainGraph?.nodes ?? []).filter((n) => n.type === "domain").map((n) => [n.id, n]));
  const layerOf = new Map<string, { id: string; name: string; description: string }>();
  for (const layer of graph.layers) for (const id of layer.nodeIds) if (!layerOf.has(id)) layerOf.set(id, layer);

  const groupFor = (id: string): string => {
    const domain = domainOf.get(id);
    if (domain) {
      const gid = `group:domain:${domain}`;
      if (!items.has(gid)) {
        const d = domainName.get(domain);
        items.set(gid, { id: gid, label: d?.name ?? domain, type: "domain", parent: null, children: [], descendants: 0, synthetic: true, summary: d?.summary });
      }
      return gid;
    }
    const layer = layerOf.get(id);
    const gid = `group:layer:${layer?.id ?? "other"}`;
    if (!items.has(gid)) {
      items.set(gid, { id: gid, label: layer?.name ?? "Other", type: "group", parent: null, children: [], descendants: 0, synthetic: true, summary: layer?.description });
    }
    return gid;
  };

  for (const id of tops) {
    const gid = groupFor(id);
    items.get(id)!.parent = gid;
    items.get(gid)!.children.push(id);
  }
  const roots = sortIds(items, [...items.values()].filter((i) => i.synthetic).map((i) => i.id));
  for (const item of items.values()) sortIds(items, item.children);
  for (const r of roots) countDescendants(items, r);
  return { items, roots };
}

export function buildFlowTree(domainGraph: KnowledgeGraph): Tree {
  const keep = (n: GraphNode) => n.type === "domain" || n.type === "flow" || n.type === "step";
  const items = new Map<string, TreeItem>();
  for (const n of domainGraph.nodes.filter(keep)) {
    items.set(n.id, { id: n.id, label: n.name, type: n.type, parent: null, children: [], node: n, descendants: 0, synthetic: false, summary: n.summary });
  }
  const link = (parentId: string, childId: string) => {
    const child = items.get(childId);
    const parent = items.get(parentId);
    if (!child || !parent || child.parent || childId === parentId) return;
    child.parent = parentId;
    parent.children.push(childId);
  };
  for (const e of domainGraph.edges) {
    if (e.type === "contains_flow" || e.type === "contains") link(e.source, e.target);
  }
  for (const flow of [...items.values()].filter((i) => i.type === "flow")) {
    const next = new Map<string, string>();
    for (const e of domainGraph.edges) {
      if (e.type === "flow_step" && items.get(e.source)?.type === "step" && items.get(e.target)?.type === "step") next.set(e.source, e.target);
    }
    const ordered: string[] = [];
    let cursor = domainGraph.edges.find((e) => e.type === "flow_step" && e.source === flow.id && items.get(e.target)?.type === "step")?.target;
    while (cursor && !ordered.includes(cursor)) {
      ordered.push(cursor);
      cursor = next.get(cursor);
    }
    for (const e of domainGraph.edges) {
      if (e.type === "flow_step" && e.source === flow.id && !ordered.includes(e.target) && items.get(e.target)?.type === "step") ordered.push(e.target);
    }
    for (const s of ordered) link(flow.id, s);
  }
  for (const item of items.values()) {
    if (item.type !== "step") sortIds(items, item.children);
  }
  const loose = [...items.values()].filter((i) => !i.parent);
  const roots = sortIds(items, loose.map((i) => i.id));
  for (const r of roots) countDescendants(items, r);
  return { items, roots };
}

export function ancestorsOf(tree: Tree, id: string): string[] {
  const out: string[] = [];
  let cur = tree.items.get(id)?.parent;
  while (cur) {
    out.unshift(cur);
    cur = tree.items.get(cur)?.parent ?? null;
  }
  return out;
}

/** Ids drawn on the map: roots, plus children of expanded visible items. */
/** Types that are never filtered out of the Code Map (groups and domains). */
const ALWAYS_VISIBLE = new Set(["domain", "group", "module"]);

function typeAllowed(item: TreeItem, types?: Set<string> | null): boolean {
  if (!types) return true;
  if (item.synthetic || ALWAYS_VISIBLE.has(item.type)) return true;
  return types.has(item.type);
}

/**
 * Nodes currently drawn on the map. `only` limits to a feature/query subset.
 * `types` omits Code Map kinds (file/class/function/variable); omitted parents
 * stay transparent so their allowed children can still appear.
 */
export function visibleIds(tree: Tree, expanded: Set<string>, only?: Set<string> | null, types?: Set<string> | null): string[] {
  const out: string[] = [];
  if (only) {
    const keep = new Set<string>();
    for (const id of only) {
      if (!tree.items.has(id)) continue;
      keep.add(id);
      for (const a of ancestorsOf(tree, id)) keep.add(a);
    }
    const walk = (id: string) => {
      if (!keep.has(id)) return;
      const item = tree.items.get(id)!;
      if (typeAllowed(item, types)) out.push(id);
      for (const c of item.children) walk(c);
    };
    for (const r of tree.roots) walk(r);
    return out;
  }
  const walk = (id: string) => {
    const item = tree.items.get(id)!;
    const allowed = typeAllowed(item, types);
    if (allowed) out.push(id);
    // Omitted nodes are transparent: keep walking into children when we reach them.
    if (allowed && !expanded.has(id)) return;
    for (const c of item.children) walk(c);
  };
  for (const r of tree.roots) walk(r);
  return out;
}

/** Nearest ancestor that is currently drawn (skips omitted types). */
export function shownParent(tree: Tree, id: string, shown: Set<string>): string | null {
  let p = tree.items.get(id)?.parent ?? null;
  while (p && !shown.has(p)) p = tree.items.get(p)?.parent ?? null;
  return p;
}

export interface LiftedEdge {
  source: string;
  target: string;
  count: number;
  types: string[];
}

const TREE_EDGE_TYPES = new Set(["contains", "contains_flow"]);

/**
 * Links between hidden nodes are moved up to the nearest visible ancestor and
 * merged, so a collapsed group still shows how it connects to the rest.
 */
export function liftEdges(tree: Tree, edges: GraphEdge[], visible: Set<string>, limit = 3000): LiftedEdge[] {
  const rep = new Map<string, string | null>();
  const repOf = (id: string): string | null => {
    if (rep.has(id)) return rep.get(id)!;
    let cur: string | null = id;
    while (cur && !visible.has(cur)) cur = tree.items.get(cur)?.parent ?? null;
    rep.set(id, cur);
    return cur;
  };
  const merged = new Map<string, LiftedEdge>();
  for (const e of edges) {
    if (TREE_EDGE_TYPES.has(e.type)) continue;
    if (e.type === "flow_step" && tree.items.get(e.source)?.type === "flow") continue;
    const a = repOf(e.source);
    const b = repOf(e.target);
    if (!a || !b || a === b) continue;
    const key = `${a}\u0000${b}`;
    const hit = merged.get(key);
    if (hit) {
      hit.count++;
      if (!hit.types.includes(e.type)) hit.types.push(e.type);
    } else {
      merged.set(key, { source: a, target: b, count: 1, types: [e.type] });
    }
  }
  return [...merged.values()].sort((x, y) => y.count - x.count).slice(0, limit);
}

/** left-right and top-down are tidy trees. dendrogram rings each generation around a center. alluvial stacks each generation in a column. */
export type MapLayout = "left-right" | "top-down" | "dendrogram" | "alluvial";
export const MAP_LAYOUTS: readonly MapLayout[] = ["left-right", "top-down", "dendrogram", "alluvial"];

/** Spacing between node corners; nodes are up to ~240px wide and ~90px tall. */
const COL = 340;
const ROW = 130;
const TD_COL = 280;
const TD_ROW = 200;
const RING = 340;
const RADIAL_SLOT = 260;

export interface NodeSpot {
  x: number;
  y: number;
  depth: number;
  /** Dendrogram: direction from the circle's center, radians. */
  angle?: number;
  /** Dendrogram: the circle center, in the same space as x and y. */
  originX?: number;
  originY?: number;
}

type Pos = Record<string, NodeSpot>;

/**
 * Tree layout. Children of an item for which `inline` is true (the ordered steps of a flow)
 * are placed in one line after it instead of fanning out.
 */
export function layoutTree(
  tree: Tree,
  visible: string[],
  inline: (item: TreeItem) => boolean = () => false,
  mode: MapLayout = "left-right",
  focusId?: string | null,
): Pos {
  const shown = new Set(visible);
  /** Children that are drawn, punching through omitted (not-shown) parents. */
  const kidsOf = (id: string) => {
    const out: string[] = [];
    const visit = (cid: string) => {
      if (shown.has(cid)) {
        out.push(cid);
        return;
      }
      for (const g of tree.items.get(cid)?.children ?? []) visit(g);
    };
    for (const c of tree.items.get(id)!.children) visit(c);
    return out;
  };
  const roots = tree.roots.filter((r) => shown.has(r));
  const focus = focusId && shown.has(focusId) ? focusId : null;
  if (mode === "dendrogram") return dendrogramLayout(tree, shown, roots, kidsOf, focus);
  if (mode === "alluvial") return alluvialLayout(tree, roots, kidsOf, focus);

  const across = mode === "left-right" ? ROW : TD_COL;
  const down = mode === "left-right" ? COL : TD_ROW;
  const at = (depth: number, slot: number) => (mode === "left-right" ? { x: depth * down, y: slot * across } : { x: slot * across, y: depth * down });
  const slotOf = (p: { x: number; y: number }) => (mode === "left-right" ? p.y / across : p.x / across);
  const pos: Pos = {};
  let slot = 0;
  const place = (id: string, depth: number): number => {
    const kids = kidsOf(id);
    if (!kids.length || inline(tree.items.get(id)!)) {
      pos[id] = { ...at(depth, slot), depth };
      kids.forEach((c, i) => {
        pos[c] = { ...at(depth + 1 + i, slot), depth: depth + 1 + i };
      });
      slot++;
      return slotOf(pos[id]);
    }
    const slots = kids.map((c) => place(c, depth + 1));
    pos[id] = { ...at(depth, (slots[0] + slots[slots.length - 1]) / 2), depth };
    return slotOf(pos[id]);
  };
  for (const r of roots) place(r, 0);
  return pos;
}

const ALLUVIAL_COL = 440;
const ALLUVIAL_ROW = 150;

/** Columns by generation, ordered so a child sits near its parent and the bands do not all cross in one knot. */
function alluvialLayout(tree: Tree, roots: string[], kidsOf: (id: string) => string[], focus: string | null): Pos {
  const depth = new Map<string, number>();
  const walk = (id: string, d: number) => {
    depth.set(id, d);
    for (const child of kidsOf(id)) walk(child, d + 1);
  };
  for (const root of roots) walk(root, 0);
  const columns = new Map<number, string[]>();
  const visit = (id: string) => {
    const d = depth.get(id) ?? 0;
    const list = columns.get(d) ?? [];
    list.push(id);
    columns.set(d, list);
    for (const child of kidsOf(id)) visit(child);
  };
  for (const root of roots) visit(root);
  const maxDepth = Math.max(0, ...depth.values());
  const pos: Pos = {};
  const placeColumn = (d: number) => {
    (columns.get(d) ?? []).forEach((id, index) => {
      pos[id] = { x: d * ALLUVIAL_COL, y: index * ALLUVIAL_ROW, depth: d };
    });
  };
  for (let d = 0; d <= maxDepth; d++) placeColumn(d);
  const yOf = (id: string) => pos[id]?.y ?? 0;
  const parentOf = (id: string) => tree.items.get(id)?.parent ?? null;
  for (let pass = 0; pass < 4; pass++) {
    for (let d = 1; d <= maxDepth; d++) {
      const ids = columns.get(d) ?? [];
      ids.sort((a, b) => yOf(parentOf(a) ?? a) - yOf(parentOf(b) ?? b) || a.localeCompare(b));
      placeColumn(d);
    }
    for (let d = maxDepth - 1; d >= 0; d--) {
      const ids = columns.get(d) ?? [];
      ids.sort((a, b) => {
        const mean = (id: string) => {
          const kids = kidsOf(id);
          if (!kids.length) return yOf(id);
          return kids.reduce((sum, kid) => sum + yOf(kid), 0) / kids.length;
        };
        return mean(a) - mean(b) || a.localeCompare(b);
      });
      placeColumn(d);
    }
  }
  if (focus && pos[focus]) {
    const spine = new Set<string>();
    let cursor: string | null = focus;
    while (cursor && pos[cursor]) {
      spine.add(cursor);
      cursor = tree.items.get(cursor)?.parent ?? null;
    }
    const target = pos[focus].y;
    for (const id of spine) {
      const delta = target - pos[id].y;
      const column = columns.get(depth.get(id) ?? 0) ?? [];
      for (const other of column) pos[other].y += delta;
    }
  }
  return pos;
}

/**
 * Circular dendrogram. With no focus, the roots sit at the middle and each
 * generation takes the next ring. With a focus, that node is the middle and
 * the rest of its tree radiates outward by how many steps away it is.
 */
function dendrogramLayout(
  tree: Tree,
  shown: Set<string>,
  roots: string[],
  kidsOf: (id: string) => string[],
  focus: string | null,
): Pos {
  if (!focus) return ringLayout(roots, kidsOf);
  const kids = new Map<string, string[]>();
  const seen = new Set<string>();
  const grow = (id: string) => {
    seen.add(id);
    const next: string[] = [];
    const item = tree.items.get(id);
    const around = [...kidsOf(id)];
    if (item?.parent && shown.has(item.parent)) around.push(item.parent);
    for (const near of around) {
      if (seen.has(near)) continue;
      seen.add(near);
      next.push(near);
    }
    kids.set(id, next);
    for (const near of next) grow(near);
  };
  grow(focus);
  const pos = ringLayout([focus], (id) => kids.get(id) ?? []);
  const pending = roots.filter((id) => !seen.has(id));
  if (!pending.length) return pos;
  let shift = Math.max(...Object.values(pos).map((p) => p.x), 0) + 280;
  for (const root of pending) {
    const extra = ringLayout([root], kidsOf);
    const minX = Math.min(...Object.values(extra).map((p) => p.x));
    const dx = shift - minX;
    for (const [id, p] of Object.entries(extra)) pos[id] = { ...p, x: p.x + dx, originX: (p.originX ?? 0) + dx };
    shift = Math.max(...Object.values(extra).map((p) => p.x + dx)) + 280;
  }
  return pos;
}

/** Each item gets a slice of the circle sized by its leaves; deeper items sit on wider rings. */
function ringLayout(roots: string[], kidsOf: (id: string) => string[]): Pos {
  const leaves = new Map<string, number>();
  const depthMax = { n: 0 };
  const count = (id: string, depth: number): number => {
    depthMax.n = Math.max(depthMax.n, depth);
    const kids = kidsOf(id);
    const n = kids.length ? kids.reduce((sum, c) => sum + count(c, depth + 1), 0) : 1;
    leaves.set(id, n);
    return n;
  };
  const total = roots.reduce((sum, r) => sum + count(r, roots.length === 1 ? 0 : 1), 0);
  const ring = Math.max(RING, (total * RADIAL_SLOT) / (2 * Math.PI * Math.max(1, depthMax.n)));
  const pos: Pos = {};
  const place = (id: string, depth: number, from: number, to: number) => {
    const angle = (from + to) / 2;
    const r = depth * ring;
    pos[id] = { x: Math.cos(angle) * r - 110, y: Math.sin(angle) * r - 40, depth, angle, originX: 0, originY: 0 };
    let start = from;
    for (const c of kidsOf(id)) {
      const span = ((to - from) * (leaves.get(c) ?? 1)) / (leaves.get(id) ?? 1);
      place(c, depth + 1, start, start + span);
      start += span;
    }
  };
  if (roots.length === 1) {
    place(roots[0], 0, 0, 2 * Math.PI);
  } else {
    let start = -Math.PI / 2;
    for (const r of roots) {
      const span = (2 * Math.PI * (leaves.get(r) ?? 1)) / Math.max(1, total);
      place(r, 1, start, start + span);
      start += span;
    }
  }
  return pos;
}
