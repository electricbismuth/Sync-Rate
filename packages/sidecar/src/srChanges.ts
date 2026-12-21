/**
 * Tracked map changes in `.sync-rate/changes.json`. User edits are written to
 * the map right away and stay "pending" until a build; agent proposals stay
 * "proposed" (not written) until the user accepts them.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { GraphKind, GraphStore } from "@sync-rate/graph-store";
import {
  NEEDS_BUILD,
  applyChange,
  emptyMapDoc,
  isChangeView,
  locateItem,
  readChanges,
  readField,
  type ChangeRecord,
  type ChangeTarget,
  type ChangeView,
  type ChangesDoc,
} from "@sync-rate/schema/changes";

export const VIEW_FILES: Record<ChangeView, { file: string; kind: GraphKind }> = {
  "code-map": { file: "code-map.json", kind: "knowledge" },
  flows: { file: "flows-graph.json", kind: "domain" },
  architecture: { file: "architecture.json", kind: "architecture" },
  "feature-trace": { file: "feature-trace.json", kind: "feature-trace" },
  ui: { file: "ui-canvas.json", kind: "ui" },
};

const ITEM_KINDS: Record<ChangeView, string[]> = {
  "code-map": ["node"],
  flows: ["node"],
  architecture: ["container", "connection", "zone"],
  "feature-trace": ["feature", "touchpoint", "step"],
  ui: ["page", "element"],
};

function dataDir(projectRoot: string): string {
  return path.join(projectRoot, ".sync-rate");
}

function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function now(): string {
  return new Date().toISOString();
}

function newId(): string {
  return crypto.randomBytes(6).toString("hex");
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function loadChanges(projectRoot: string): ChangesDoc {
  try {
    return readChanges(JSON.parse(fs.readFileSync(path.join(dataDir(projectRoot), "changes.json"), "utf8")));
  } catch {
    return readChanges(null);
  }
}

function saveChanges(projectRoot: string, doc: ChangesDoc): void {
  writeJson(path.join(dataDir(projectRoot), "changes.json"), doc);
}

function emptyMap(view: ChangeView, projectName: string): ChangeTarget {
  return emptyMapDoc(view, projectName);
}

function readMap(projectRoot: string, view: ChangeView): ChangeTarget | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(dataDir(projectRoot), VIEW_FILES[view].file), "utf8")) as ChangeTarget;
  } catch {
    return null;
  }
}

async function writeMap(store: GraphStore, projectId: string, projectRoot: string, view: ChangeView, doc: ChangeTarget): Promise<void> {
  writeJson(path.join(dataDir(projectRoot), VIEW_FILES[view].file), doc);
  await store.putGraph(projectId, VIEW_FILES[view].kind, doc as unknown as Record<string, unknown>);
}

class MapCache {
  private maps = new Map<ChangeView, ChangeTarget>();
  private dirty = new Set<ChangeView>();

  constructor(private readonly projectRoot: string) {}

  get(view: ChangeView, create = false): ChangeTarget | null {
    const hit = this.maps.get(view);
    if (hit) return hit;
    const doc = readMap(this.projectRoot, view) ?? (create ? emptyMap(view, path.basename(this.projectRoot)) : null);
    if (doc) this.maps.set(view, doc);
    return doc;
  }

  touch(view: ChangeView): void {
    this.dirty.add(view);
  }

  async flush(store: GraphStore, projectId: string): Promise<void> {
    for (const view of this.dirty) await writeMap(store, projectId, this.projectRoot, view, this.maps.get(view)!);
    this.dirty.clear();
  }
}

export interface EditInput {
  view: ChangeView;
  nodeId: string;
  itemKind?: string;
  field: string;
  value: unknown;
  label?: string;
}

export interface AddInput {
  view: ChangeView;
  itemKind: string;
  parentId?: string;
  item: Record<string, unknown>;
  label?: string;
  note?: string;
}

/** Insert a new map item (e.g. UI element) and track it as a pending change. */
export async function addMap(store: GraphStore, projectId: string, projectRoot: string, input: AddInput): Promise<ChangesDoc> {
  const maps = new MapCache(projectRoot);
  const map = maps.get(input.view);
  if (!map) throw Object.assign(new Error(`no ${input.view} map yet`), { status: 404 });
  const allowed = ITEM_KINDS[input.view];
  if (!allowed.includes(input.itemKind)) {
    throw Object.assign(new Error(`cannot add ${input.itemKind} on ${input.view}`), { status: 400 });
  }
  const nodeId = String(input.item.id || "").trim();
  if (!nodeId) throw Object.assign(new Error("item.id is required"), { status: 400 });
  if (locateItem(input.view, map, nodeId, input.itemKind)) {
    throw Object.assign(new Error(`${nodeId} already exists`), { status: 409 });
  }
  if (input.view === "ui" && input.itemKind === "element") {
    const pageId = input.parentId || String(input.item.pageId || "");
    if (!pageId || !locateItem("ui", map, pageId, "page")) {
      throw Object.assign(new Error("element needs a parent page"), { status: 400 });
    }
    input.item.pageId = pageId;
  }
  const label = input.label || String(input.item.label ?? input.item.name ?? nodeId);
  const change: ChangeRecord = {
    id: newId(),
    view: input.view,
    op: "add",
    nodeId,
    itemKind: input.itemKind,
    label,
    item: { ...input.item, id: nodeId },
    ...(input.parentId || input.item.pageId
      ? { parentId: String(input.parentId || input.item.pageId) }
      : {}),
    note: input.note || `Added ${label}`,
    status: "pending",
    source: "user",
    createdAt: now(),
    updatedAt: now(),
  };
  applyChange(input.view, map, change, "forward");
  maps.touch(input.view);
  await maps.flush(store, projectId);
  const doc = loadChanges(projectRoot);
  doc.changes.push(change);
  saveChanges(projectRoot, doc);
  return doc;
}

export interface RemoveInput {
  view: ChangeView;
  nodeId: string;
  itemKind?: string;
  label?: string;
  note?: string;
}

/** Remove a map item and track it as a pending change. */
export async function removeMap(store: GraphStore, projectId: string, projectRoot: string, input: RemoveInput): Promise<ChangesDoc> {
  const maps = new MapCache(projectRoot);
  const map = maps.get(input.view);
  if (!map) throw Object.assign(new Error(`no ${input.view} map yet`), { status: 404 });
  const loc = locateItem(input.view, map, input.nodeId, input.itemKind);
  if (!loc) throw Object.assign(new Error(`${input.nodeId} is not on the ${input.view} map`), { status: 404 });
  const label = input.label || String(loc.item.name ?? loc.item.label ?? input.nodeId);
  const change: ChangeRecord = {
    id: newId(),
    view: input.view,
    op: "remove",
    nodeId: input.nodeId,
    itemKind: loc.itemKind,
    label,
    note: input.note || `Removed ${label}`,
    status: "pending",
    source: "user",
    createdAt: now(),
    updatedAt: now(),
  };
  applyChange(input.view, map, change, "forward");
  maps.touch(input.view);
  await maps.flush(store, projectId);
  const doc = loadChanges(projectRoot);
  // Drop pending adds for the same node; otherwise keep the remove.
  const pendingAdd = doc.changes.find(
    (c) => c.source === "user" && c.status === "pending" && c.op === "add" && c.view === input.view && c.nodeId === input.nodeId,
  );
  if (pendingAdd) {
    doc.changes = doc.changes.filter((c) => c !== pendingAdd);
  } else {
    doc.changes.push(change);
  }
  // Drop pending field edits for the removed item.
  doc.changes = doc.changes.filter(
    (c) => !(c.status === "pending" && c.view === input.view && c.nodeId === input.nodeId && c.op === "modify"),
  );
  saveChanges(projectRoot, doc);
  return doc;
}

/** Save a user edit to the map and track it as a pending change. */
export async function editMap(store: GraphStore, projectId: string, projectRoot: string, input: EditInput): Promise<ChangesDoc> {
  const maps = new MapCache(projectRoot);
  const map = maps.get(input.view);
  if (!map) throw Object.assign(new Error(`no ${input.view} map yet`), { status: 404 });
  const loc = locateItem(input.view, map, input.nodeId, input.itemKind);
  if (!loc) throw Object.assign(new Error(`${input.nodeId} is not on the ${input.view} map`), { status: 404 });

  const doc = loadChanges(projectRoot);
  const current = readField(loc.item, input.field);
  const existing = doc.changes.find(
    (c) => c.source === "user" && c.status === "pending" && c.op === "modify" && c.view === input.view && c.nodeId === input.nodeId && c.field === input.field,
  );
  const label = input.label || String(loc.item.name ?? loc.item.label ?? input.nodeId);
  if (existing) {
    existing.after = input.value;
    existing.updatedAt = now();
    if (same(existing.before, input.value)) doc.changes = doc.changes.filter((c) => c !== existing);
  } else {
    if (same(current, input.value)) return doc;
    doc.changes.push({
      id: newId(),
      view: input.view,
      op: "modify",
      nodeId: input.nodeId,
      itemKind: loc.itemKind,
      label,
      field: input.field,
      before: current,
      after: input.value,
      note: input.field === "position" ? `Moved ${label}` : `Edited the ${input.field} of ${label}`,
      status: "pending",
      source: "user",
      createdAt: now(),
      updatedAt: now(),
    });
  }
  applyChange(input.view, map, { op: "modify", field: input.field, after: input.value, nodeId: input.nodeId, itemKind: input.itemKind } as ChangeRecord);
  maps.touch(input.view);
  await maps.flush(store, projectId);
  saveChanges(projectRoot, doc);
  return doc;
}

export type ResolveAction = "accept" | "reject" | "discard" | "clear" | "built";

/**
 * accept: write proposed changes to the maps (then they wait for a build).
 * reject: drop proposed changes. discard: undo pending/accepted changes.
 * built: mark as built. clear: forget built changes.
 */
export async function resolveChanges(
  store: GraphStore,
  projectId: string,
  projectRoot: string,
  ids: string[],
  action: ResolveAction,
): Promise<ChangesDoc> {
  const doc = loadChanges(projectRoot);
  const wanted = new Set(ids);
  const picked = doc.changes.filter((c) => wanted.has(c.id));
  const maps = new MapCache(projectRoot);

  if (action === "accept") {
    for (const change of picked.filter((c) => c.status === "proposed")) {
      const map = maps.get(change.view, true)!;
      if (change.op === "modify" && change.field && change.before === undefined) {
        const loc = locateItem(change.view, map, change.nodeId, change.itemKind);
        if (loc) change.before = readField(loc.item, change.field);
      }
      applyChange(change.view, map, change, "forward");
      maps.touch(change.view);
      change.status = "accepted";
      change.updatedAt = now();
    }
  } else if (action === "reject") {
    const drop = new Set(picked.filter((c) => c.status === "proposed").map((c) => c.id));
    doc.changes = doc.changes.filter((c) => !drop.has(c.id));
  } else if (action === "discard") {
    const undo = picked.filter((c) => NEEDS_BUILD.has(c.status)).reverse();
    for (const change of undo) {
      const map = maps.get(change.view);
      if (map && applyChange(change.view, map, change, "revert")) maps.touch(change.view);
    }
    const drop = new Set(undo.map((c) => c.id));
    doc.changes = doc.changes.filter((c) => !drop.has(c.id));
  } else if (action === "built") {
    for (const change of picked.filter((c) => NEEDS_BUILD.has(c.status))) {
      change.status = "built";
      change.updatedAt = now();
    }
  } else if (action === "clear") {
    doc.changes = doc.changes.filter((c) => !(wanted.has(c.id) && c.status === "built"));
  }

  await maps.flush(store, projectId);
  const liveBatches = new Set(doc.changes.map((c) => c.batchId).filter(Boolean));
  doc.batches = doc.batches.filter((b) => liveBatches.has(b.id));
  saveChanges(projectRoot, doc);
  return doc;
}

/**
 * Put tracked changes back after a scan or an agent phase rewrote a map.
 * Waiting changes are re-applied; built edits to text are kept as well.
 */
export async function reapplyChanges(store: GraphStore, projectId: string, projectRoot: string, views?: ChangeView[]): Promise<number> {
  const doc = loadChanges(projectRoot);
  const maps = new MapCache(projectRoot);
  let applied = 0;
  for (const change of doc.changes) {
    if (views && !views.includes(change.view)) continue;
    const keep = NEEDS_BUILD.has(change.status) || (change.status === "built" && change.op === "modify");
    if (!keep) continue;
    const map = maps.get(change.view);
    if (!map) continue;
    if (applyChange(change.view, map, change, "forward")) {
      maps.touch(change.view);
      applied++;
    }
  }
  await maps.flush(store, projectId);
  saveChanges(projectRoot, doc);
  return applied;
}

function rec(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Validate an agent proposal and record it as one batch of proposed changes. */
export function recordProposal(projectRoot: string, request: string, raw: unknown): { doc: ChangesDoc; batchId: string; ids: string[]; dropped: number } {
  const data = rec(raw) ?? {};
  const list = Array.isArray(data.changes) ? data.changes : Array.isArray(raw) ? (raw as unknown[]) : [];
  const batchId = newId();
  const created: ChangeRecord[] = [];
  let dropped = 0;
  for (const item of list) {
    const c = rec(item);
    const view = c?.view;
    const op = str(c?.op);
    const nodeId = str(c?.nodeId) || str(c?.id);
    if (!c || !isChangeView(view) || !["add", "remove", "modify"].includes(op) || !nodeId) {
      dropped++;
      continue;
    }
    const kinds = ITEM_KINDS[view];
    const itemKind = kinds.includes(str(c.itemKind)) ? str(c.itemKind) : kinds[0];
    const field = str(c.field);
    if (op === "modify" && !field) {
      dropped++;
      continue;
    }
    const itemRaw = rec(c.item);
    if (op === "add" && !itemRaw) {
      dropped++;
      continue;
    }
    created.push({
      id: newId(),
      view,
      op: op as ChangeRecord["op"],
      nodeId,
      itemKind,
      label: str(c.label) || str(itemRaw?.name) || str(itemRaw?.label) || nodeId,
      ...(field ? { field } : {}),
      ...(op === "modify" ? { after: c.after } : {}),
      ...(itemRaw ? { item: itemRaw } : {}),
      ...(str(c.parentId) ? { parentId: str(c.parentId) } : {}),
      note: str(c.note) || str(c.summary),
      status: "proposed",
      source: "agent",
      batchId,
      createdAt: now(),
      updatedAt: now(),
    });
  }
  const doc = loadChanges(projectRoot);
  // Keep earlier proposed batches the user has not accepted/rejected yet.
  const taken = new Set(doc.changes.filter((c) => c.status === "proposed").map((c) => `${c.view}:${c.nodeId}`));
  const fresh: ChangeRecord[] = [];
  for (const change of created) {
    const key = `${change.view}:${change.nodeId}`;
    if (taken.has(key)) {
      dropped++;
      continue;
    }
    taken.add(key);
    fresh.push(change);
  }
  doc.changes = doc.changes.concat(fresh);
  const liveBatches = new Set(doc.changes.map((c) => c.batchId).filter(Boolean));
  doc.batches = doc.batches.filter((b) => liveBatches.has(b.id));
  if (fresh.length) doc.batches.push({ id: batchId, request, summary: str(data.summary), createdAt: now() });
  saveChanges(projectRoot, doc);
  return { doc, batchId, ids: fresh.map((c) => c.id), dropped };
}
