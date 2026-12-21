/**
 * Tracked map changes (changes.json). A user edit or an agent proposal is a
 * ChangeRecord; it stays active until the agent builds the code to match.
 * Browser-safe: the sidecar applies changes to the saved maps, the dashboard
 * overlays proposed ones so they can be reviewed before anything is written.
 */
import type { ArchitectureDoc, FeatureTraceDoc, UiCanvasDoc } from "./maps.js";
import type { GraphEdge, GraphNode, KnowledgeGraph, NodeType } from "./types.js";

export type ChangeView = "code-map" | "flows" | "architecture" | "feature-trace" | "ui";
export const CHANGE_VIEWS: readonly ChangeView[] = ["code-map", "flows", "architecture", "feature-trace", "ui"];

export type ChangeOp = "add" | "remove" | "modify";
/**
 * proposed: suggested by the agent, not written to the map yet.
 * pending: a user edit, already written to the map, waiting for a build.
 * accepted: an accepted proposal, written to the map, waiting for a build.
 * built: the agent has updated the code to match.
 */
export type ChangeStatus = "proposed" | "pending" | "accepted" | "built";
export type ChangeSource = "user" | "agent";

export interface ChangeRecord {
  id: string;
  view: ChangeView;
  op: ChangeOp;
  nodeId: string;
  /** node, container, connection, zone, feature, touchpoint, step, page, or element. */
  itemKind?: string;
  label: string;
  field?: string;
  before?: unknown;
  after?: unknown;
  /** The item to insert (add), or a snapshot of the removed item (remove). */
  item?: Record<string, unknown>;
  /** Container the new item goes under: file or class, domain or flow, feature or touchpoint, zone, page. */
  parentId?: string;
  /** Links removed with the item, kept so a remove can be undone. */
  removedLinks?: Record<string, unknown>[];
  note: string;
  status: ChangeStatus;
  source: ChangeSource;
  batchId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChangeBatch {
  id: string;
  request: string;
  summary: string;
  createdAt: string;
}

export interface ChangesDoc {
  version: string;
  kind: "changes";
  changes: ChangeRecord[];
  batches: ChangeBatch[];
}

export const ACTIVE_STATUSES: ReadonlySet<ChangeStatus> = new Set<ChangeStatus>(["proposed", "pending", "accepted"]);
export const NEEDS_BUILD: ReadonlySet<ChangeStatus> = new Set<ChangeStatus>(["pending", "accepted"]);

export function emptyChanges(): ChangesDoc {
  return { version: "1.0.0", kind: "changes", changes: [], batches: [] };
}

export type ChangeTarget = KnowledgeGraph | ArchitectureDoc | FeatureTraceDoc | UiCanvasDoc;

export function isChangeView(value: unknown): value is ChangeView {
  return typeof value === "string" && (CHANGE_VIEWS as readonly string[]).includes(value);
}

const OPS = new Set(["add", "remove", "modify"]);
const STATUSES = new Set(["proposed", "pending", "accepted", "built"]);

function rec(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function readChanges(raw: unknown): ChangesDoc {
  const data = rec(raw);
  if (!data) return emptyChanges();
  const changes: ChangeRecord[] = [];
  for (const item of Array.isArray(data.changes) ? data.changes : []) {
    const c = rec(item);
    if (!c || !str(c.id) || !isChangeView(c.view) || !OPS.has(str(c.op)) || !str(c.nodeId)) continue;
    changes.push({
      ...(c as unknown as ChangeRecord),
      status: STATUSES.has(str(c.status)) ? (c.status as ChangeStatus) : "pending",
      source: c.source === "agent" ? "agent" : "user",
      label: str(c.label) || str(c.nodeId),
      note: str(c.note),
    });
  }
  const batches = (Array.isArray(data.batches) ? data.batches : [])
    .map(rec)
    .filter((b): b is Record<string, unknown> => Boolean(b && str(b.id)))
    .map((b) => ({ id: str(b.id), request: str(b.request), summary: str(b.summary), createdAt: str(b.createdAt) }));
  return { version: "1.0.0", kind: "changes", changes, batches };
}

type Row = Record<string, unknown>;

/** Blank map used when proposing adds on a brand-new project that has no saved map yet. */
export function emptyMapDoc(view: ChangeView, projectName: string): ChangeTarget {
  const project = { name: projectName, languages: [] as string[], frameworks: [] as string[], description: "", analyzedAt: new Date().toISOString(), gitCommitHash: "" };
  switch (view) {
    case "code-map":
    case "flows":
      return { version: "1.0.0", project, nodes: [], edges: [], layers: [], tour: [] };
    case "architecture":
      return { version: "1.0.0", kind: "architecture", projectName, description: "", summary: "", zones: [], containers: [], connections: [], flow: null, unknowns: [], glossary: [] };
    case "feature-trace":
      return { version: "1.0.0", kind: "feature-trace", projectName, summary: "", features: [], touchpoints: [], steps: [], links: [] };
    case "ui":
      return { version: "1.0.0", kind: "ui-canvas", projectName, hasGui: true, summary: "", pages: [] };
  }
}

function listsOf(view: ChangeView, doc: ChangeTarget): Array<[string, Row[]]> {
  const d = doc as unknown as Record<string, unknown>;
  const arr = (key: string) => (Array.isArray(d[key]) ? (d[key] as Row[]) : []);
  switch (view) {
    case "code-map":
    case "flows":
      return [["node", arr("nodes")]];
    case "architecture":
      return [["container", arr("containers")], ["connection", arr("connections")], ["zone", arr("zones")]];
    case "feature-trace":
      return [["feature", arr("features")], ["touchpoint", arr("touchpoints")], ["step", arr("steps")]];
    case "ui":
      return [["page", arr("pages")], ...arr("pages").map((p): [string, Row[]] => ["element", Array.isArray(p.elements) ? (p.elements as Row[]) : []])];
  }
}

export interface LocatedItem {
  list: Row[];
  index: number;
  item: Row;
  itemKind: string;
}

export function locateItem(view: ChangeView, doc: ChangeTarget, nodeId: string, itemKind?: string): LocatedItem | null {
  for (const [kind, list] of listsOf(view, doc)) {
    if (itemKind && itemKind !== kind && !(itemKind === "node" && (view === "code-map" || view === "flows"))) continue;
    const index = list.findIndex((row) => row.id === nodeId);
    if (index >= 0) return { list, index, item: list[index], itemKind: kind };
  }
  return null;
}

/** The field a summary edit targets for each kind of item. */
export function summaryField(view: ChangeView, itemKind?: string): string {
  if (view === "architecture") return itemKind === "connection" ? "what" : "purpose";
  if (view === "ui") return "purpose";
  return "summary";
}

export function readField(item: Row, field: string): unknown {
  if (field === "position") return { x: item.x, y: item.y, w: item.w, h: item.h };
  return item[field];
}

function writeField(item: Row, field: string, value: unknown): void {
  if (field === "position") {
    const pos = rec(value) ?? {};
    for (const key of ["x", "y", "w", "h"]) if (typeof pos[key] === "number") item[key] = pos[key];
    return;
  }
  item[field] = value;
}

function clone<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

const NODE_TYPES: ReadonlySet<string> = new Set([
  "file", "function", "class", "variable", "module", "concept", "config", "document", "service", "table",
  "endpoint", "pipeline", "schema", "resource", "domain", "flow", "step", "component", "page", "screen",
]);

function graphNode(view: ChangeView, id: string, item: Row, parent: Row | undefined): GraphNode {
  const fallback: NodeType = view === "flows" ? (parent?.type === "domain" ? "flow" : parent ? "step" : "domain") : "function";
  const type = NODE_TYPES.has(str(item.type)) ? (item.type as NodeType) : fallback;
  return {
    id,
    type,
    name: str(item.name) || str(item.label) || id,
    summary: str(item.summary),
    tags: Array.isArray(item.tags) ? item.tags.map(String) : ["proposed"],
    complexity: item.complexity === "moderate" || item.complexity === "complex" ? item.complexity : "simple",
    ...(str(item.filePath) || str(parent?.filePath) ? { filePath: str(item.filePath) || str(parent?.filePath) } : {}),
  };
}

function edgeTypeUnder(view: ChangeView, parent: Row | undefined): GraphEdge["type"] {
  if (view === "code-map") return "contains";
  if (parent?.type === "domain") return "contains_flow";
  return "flow_step";
}

function insertItem(view: ChangeView, doc: ChangeTarget, change: ChangeRecord): void {
  const item = change.item ?? {};
  const id = change.nodeId;
  if (view === "code-map" || view === "flows") {
    const graph = doc as KnowledgeGraph;
    const found = change.parentId ? graph.nodes.find((n) => n.id === change.parentId) : undefined;
    const parent = found as unknown as Row | undefined;
    graph.nodes.push(graphNode(view, id, item, parent));
    if (found) graph.edges.push({ source: found.id, target: id, type: edgeTypeUnder(view, parent), direction: "forward", weight: 1 });
    const ids = new Set(graph.nodes.map((n) => n.id));
    for (const raw of Array.isArray(item.edges) ? item.edges : []) {
      const e = rec(raw);
      if (!e || !ids.has(str(e.source)) || !ids.has(str(e.target))) continue;
      graph.edges.push({ source: str(e.source), target: str(e.target), type: (str(e.type) || "depends_on") as GraphEdge["type"], direction: "forward", weight: 1 });
    }
    return;
  }
  if (view === "architecture") {
    const arch = doc as ArchitectureDoc;
    if (change.itemKind === "zone") {
      if (!arch.zones.some((z) => z.id === id)) {
        arch.zones.push({
          id,
          name: str(item.name) || change.label || id,
          kind: str(item.kind) || "other",
        });
      }
      return;
    }
    if (change.itemKind === "connection") {
      arch.connections.push({
        id, from: str(item.from), to: str(item.to), what: str(item.what), method: str(item.method),
        direction: str(item.direction) || "one-way", optional: item.optional === true, onDiagram: item.onDiagram !== false, confidence: "proposed",
      });
      return;
    }
    const zoneId = change.parentId || str(item.zoneId) || arch.zones[0]?.id || "project";
    if (!arch.zones.some((z) => z.id === zoneId)) arch.zones.push({ id: zoneId, name: zoneId, kind: "other" });
    arch.containers.push({
      id, name: str(item.name) || change.label, productName: str(item.productName), zoneId, external: item.external === true,
      purpose: str(item.purpose) || str(item.summary), location: str(item.location), languages: [],
      dataStored: str(item.dataStored), offline: str(item.offline), confidence: "proposed",
    });
    return;
  }
  if (view === "feature-trace") {
    const trace = doc as FeatureTraceDoc;
    if (change.itemKind === "touchpoint") {
      const featureId = change.parentId || str(item.featureId);
      trace.touchpoints.push({
        id, featureId, kind: str(item.kind) || "ui", subKind: str(item.subKind), label: str(item.label) || change.label,
        summary: str(item.summary), evidence: [],
      });
      const feature = trace.features.find((f) => f.id === featureId);
      if (feature && !feature.touchpointIds.includes(id)) feature.touchpointIds.push(id);
      return;
    }
    if (change.itemKind === "step") {
      trace.steps.push({
        id, label: str(item.label) || change.label, summary: str(item.summary), file: str(item.file),
        ...(typeof item.line === "number" ? { line: item.line } : {}), role: str(item.role) || "function",
      });
      if (change.parentId) {
        const order = trace.links.filter((l) => l.touchpointId === change.parentId).length + 1;
        trace.links.push({ source: change.parentId, target: id, type: "traces", order, touchpointId: change.parentId });
      }
      return;
    }
    trace.features.push({ id, name: str(item.name) || change.label, summary: str(item.summary), touchpointIds: [], flowIds: [], confidence: "proposed" });
    return;
  }
  const ui = doc as UiCanvasDoc;
  if (change.itemKind === "element") {
    const page = ui.pages.find((p) => p.id === change.parentId);
    if (!page) return;
    page.elements.push({
      id, pageId: page.id, kind: str(item.kind) || "other", label: str(item.label) || change.label, text: str(item.text),
      purpose: str(item.purpose), x: Number(item.x) || 24, y: Number(item.y) || 24, w: Number(item.w) || 160, h: Number(item.h) || 40,
    });
    return;
  }
  ui.pages.push({
    id, name: str(item.name) || change.label, route: str(item.route), purpose: str(item.purpose),
    width: Number(item.width) || 1280, height: Number(item.height) || 800, elements: [],
  });
}

function linksTouching(view: ChangeView, doc: ChangeTarget, id: string): Array<[Row[], Row]> {
  const d = doc as unknown as Record<string, unknown>;
  const out: Array<[Row[], Row]> = [];
  const scan = (key: string, match: (row: Row) => boolean) => {
    const list = Array.isArray(d[key]) ? (d[key] as Row[]) : [];
    for (const row of list) if (match(row)) out.push([list, row]);
  };
  if (view === "code-map" || view === "flows") scan("edges", (e) => e.source === id || e.target === id);
  if (view === "architecture") scan("connections", (c) => c.from === id || c.to === id);
  if (view === "feature-trace") scan("links", (l) => l.source === id || l.target === id || l.touchpointId === id);
  return out;
}

function removeItem(view: ChangeView, doc: ChangeTarget, change: ChangeRecord, loc: LocatedItem): void {
  if (!change.item) change.item = clone(loc.item);
  const touching = linksTouching(view, doc, change.nodeId);
  if (!change.removedLinks) change.removedLinks = touching.map(([, row]) => clone(row));
  for (const [list, row] of touching) {
    const at = list.indexOf(row);
    if (at >= 0) list.splice(at, 1);
  }
  loc.list.splice(loc.index, 1);
  if (view === "feature-trace") {
    for (const f of (doc as FeatureTraceDoc).features) f.touchpointIds = f.touchpointIds.filter((t) => t !== change.nodeId);
  }
}

function restoreItem(view: ChangeView, doc: ChangeTarget, change: ChangeRecord): void {
  if (!change.item || locateItem(view, doc, change.nodeId, change.itemKind)) return;
  const d = doc as unknown as Record<string, unknown>;
  const item = clone(change.item);
  const push = (key: string, row: Row) => {
    if (Array.isArray(d[key])) (d[key] as Row[]).push(row);
  };
  if (view === "code-map" || view === "flows") push("nodes", item);
  else if (view === "architecture") push(change.itemKind === "connection" ? "connections" : change.itemKind === "zone" ? "zones" : "containers", item);
  else if (view === "feature-trace") push(change.itemKind === "touchpoint" ? "touchpoints" : change.itemKind === "step" ? "steps" : "features", item);
  else if (change.itemKind === "element") (doc as UiCanvasDoc).pages.find((p) => p.id === item.pageId)?.elements.push(item as never);
  else push("pages", item);
  const linkKey = view === "architecture" ? "connections" : view === "feature-trace" ? "links" : "edges";
  for (const link of change.removedLinks ?? []) push(linkKey, clone(link));
  if (view === "feature-trace" && change.itemKind === "touchpoint") {
    const feature = (doc as FeatureTraceDoc).features.find((f) => f.id === item.featureId);
    if (feature && !feature.touchpointIds.includes(change.nodeId)) feature.touchpointIds.push(change.nodeId);
  }
}

/**
 * Apply (forward) or undo (revert) one change on a map document, in place.
 * A remove fills in change.item / change.removedLinks so it can be undone.
 * Returns false when the target item is missing.
 */
export function applyChange(view: ChangeView, doc: ChangeTarget, change: ChangeRecord, direction: "forward" | "revert" = "forward"): boolean {
  const loc = locateItem(view, doc, change.nodeId, change.itemKind);
  if (change.op === "modify") {
    if (!loc || !change.field) return false;
    writeField(loc.item, change.field, direction === "forward" ? change.after : change.before);
    return true;
  }
  const adding = (change.op === "add") === (direction === "forward");
  if (adding) {
    if (loc) return true;
    if (change.op === "add") insertItem(view, doc, change);
    else restoreItem(view, doc, change);
    return true;
  }
  if (!loc) return false;
  removeItem(view, doc, change, loc);
  return true;
}

export function activeChanges(changes: ChangeRecord[], view: ChangeView): ChangeRecord[] {
  return changes.filter((c) => c.view === view && ACTIVE_STATUSES.has(c.status));
}

/** Latest active change per node id, for highlighting. */
export function changeMarks(changes: ChangeRecord[], view: ChangeView): Map<string, ChangeRecord> {
  const marks = new Map<string, ChangeRecord>();
  for (const change of activeChanges(changes, view)) {
    const prev = marks.get(change.nodeId);
    if (!prev || prev.op === "modify" || change.op !== "modify") marks.set(change.nodeId, change);
  }
  return marks;
}

/**
 * The map as it would look with the proposed changes: adds and edits are
 * applied to a copy; removes stay visible so they can be shown in red.
 * When there is no saved map yet (new project), builds from an empty map so
 * proposed adds still appear for review.
 */
export function withProposals<T extends ChangeTarget>(
  view: ChangeView,
  doc: T | null | undefined,
  changes: ChangeRecord[],
  projectName = "project",
): T | null {
  const proposed = changes.filter((c) => c.view === view && c.status === "proposed" && c.op !== "remove");
  if (!doc && !proposed.length) return null;
  const base = (doc ?? emptyMapDoc(view, projectName)) as T;
  if (!proposed.length) return base;
  const copy = clone(base);
  for (const change of proposed) applyChange(view, copy, { ...change }, "forward");
  return copy;
}
