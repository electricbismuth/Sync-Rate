/**
 * Feature Trace and Architecture documents.
 * The agent writes these shapes. A Code Map-style node graph is accepted too,
 * so an older file still opens.
 */

export interface TraceFeature {
  id: string;
  name: string;
  summary: string;
  touchpointIds: string[];
  flowIds: string[];
  confidence: string;
}

export interface TraceEvidence {
  file: string;
  line?: number;
}

export interface TraceTouchpoint {
  id: string;
  featureId: string;
  kind: string;
  subKind: string;
  label: string;
  summary: string;
  evidence: TraceEvidence[];
  /** "input" (the user or world drives it), "output" (the app drives it) or "both". Optional. */
  direction?: string;
  /** "high" | "medium" | "low". Optional. */
  confidence?: string;
}

export interface TraceStep {
  id: string;
  label: string;
  summary: string;
  file: string;
  line?: number;
  role: string;
  /** True when the chain breaks here (the code that connects the steps was not found). Optional. */
  gap?: boolean;
  gapReason?: string;
  confidence?: string;
}

export interface TraceLink {
  source: string;
  target: string;
  type: string;
  order: number;
  touchpointId: string;
}

export interface FeatureTraceDoc {
  version: string;
  kind: "feature-trace";
  projectName: string;
  summary: string;
  features: TraceFeature[];
  touchpoints: TraceTouchpoint[];
  steps: TraceStep[];
  links: TraceLink[];
}

export interface ArchZone {
  id: string;
  name: string;
  kind: string;
}

export interface ArchContainer {
  id: string;
  name: string;
  productName: string;
  zoneId: string;
  external: boolean;
  purpose: string;
  location: string;
  languages: string[];
  dataStored: string;
  offline: string;
  confidence: string;
}

export interface ArchConnection {
  id: string;
  from: string;
  to: string;
  what: string;
  method: string;
  direction: string;
  optional: boolean;
  onDiagram: boolean;
  confidence: string;
}

export interface ArchFlowStep {
  order: number;
  text: string;
}

export interface ArchitectureDoc {
  version: string;
  kind: "architecture";
  projectName: string;
  description: string;
  summary: string;
  zones: ArchZone[];
  containers: ArchContainer[];
  connections: ArchConnection[];
  flow: { name: string; steps: ArchFlowStep[] } | null;
  unknowns: Array<{ item: string; whereToLook: string }>;
  glossary: Array<{ term: string; plain: string }>;
}

function rec(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function factText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  const row = rec(value);
  return row ? str(row.text) || str(row.summary) || str(row.name) : "";
}

function projectName(data: Record<string, unknown>): string {
  const project = rec(data.project);
  return (project && (str(project.name) || str(project.description))) || str(data.name) || "Project";
}

function fromTraceDocument(data: Record<string, unknown>): FeatureTraceDoc | null {
  const features: TraceFeature[] = [];
  for (const item of list(data.features)) {
    const row = rec(item);
    if (!row) continue;
    const id = str(row.id);
    const name = str(row.name) || str(row.label);
    if (!id || !name) continue;
    features.push({
      id,
      name,
      summary: str(row.summary),
      touchpointIds: list(row.touchpointIds).map(str).filter(Boolean),
      flowIds: list(row.flowIds).map(str).filter(Boolean),
      confidence: str(row.confidence),
    });
  }
  if (!features.length) return null;

  const touchpoints: TraceTouchpoint[] = [];
  for (const item of list(data.touchpoints)) {
    const row = rec(item);
    if (!row) continue;
    const id = str(row.id);
    if (!id) continue;
    const evidence: TraceEvidence[] = [];
    for (const ev of list(row.evidence)) {
      const e = rec(ev);
      if (!e || !str(e.file)) continue;
      evidence.push({ file: str(e.file), line: typeof e.line === "number" ? e.line : undefined });
    }
    touchpoints.push({
      id,
      featureId: str(row.featureId),
      kind: str(row.kind) || "other",
      subKind: str(row.subKind),
      label: str(row.label) || str(row.name) || id,
      summary: str(row.summary),
      evidence,
      ...(str(row.direction) ? { direction: str(row.direction) } : {}),
      ...(str(row.confidence) ? { confidence: str(row.confidence) } : {}),
    });
  }

  const steps: TraceStep[] = [];
  for (const item of list(data.steps)) {
    const row = rec(item);
    if (!row) continue;
    const id = str(row.id);
    if (!id) continue;
    steps.push({
      id,
      label: str(row.label) || str(row.symbol) || str(row.name) || id,
      summary: str(row.summary),
      file: str(row.file) || str(row.filePath),
      line: typeof row.line === "number" ? row.line : undefined,
      role: str(row.role) || str(row.roleText),
      ...(row.gap === true ? { gap: true } : {}),
      ...(str(row.gapReason) ? { gapReason: str(row.gapReason) } : {}),
      ...(str(row.confidence) ? { confidence: str(row.confidence) } : {}),
    });
  }

  const links: TraceLink[] = [];
  for (const item of list(data.edges).concat(list(data.links))) {
    const row = rec(item);
    if (!row) continue;
    const source = str(row.source);
    const target = str(row.target);
    if (!source || !target) continue;
    links.push({
      source,
      target,
      type: str(row.type) || "traces",
      order: typeof row.order === "number" ? row.order : links.length + 1,
      touchpointId: str(row.touchpointId) || source,
    });
  }

  return {
    version: str(data.version) || "1.0.0",
    kind: "feature-trace",
    projectName: projectName(data),
    summary: str(data.summary),
    features,
    touchpoints,
    steps,
    links,
  };
}

function fromCodeMapTrace(data: Record<string, unknown>): FeatureTraceDoc | null {
  const nodes = list(data.nodes).map(rec).filter((n): n is Record<string, unknown> => Boolean(n));
  const edges = list(data.edges).map(rec).filter((n): n is Record<string, unknown> => Boolean(n));
  const byId = new Map(nodes.map((n) => [str(n.id), n]));
  const features: TraceFeature[] = [];
  for (const node of nodes) {
    const tags = list(node.tags).map(str);
    const isFeature = node.type === "concept" || tags.includes("feature");
    if (!isFeature || !str(node.id) || !str(node.name)) continue;
    features.push({
      id: str(node.id),
      name: str(node.name),
      summary: str(node.summary),
      touchpointIds: [],
      flowIds: [],
      confidence: "",
    });
  }
  if (!features.length) return null;

  const touchpoints: TraceTouchpoint[] = [];
  const steps: TraceStep[] = [];
  const links: TraceLink[] = [];
  const seenSteps = new Set<string>();
  for (const feature of features) {
    let order = 1;
    for (const edge of edges) {
      const source = str(edge.source);
      const target = str(edge.target);
      const otherId = source === feature.id ? target : target === feature.id ? source : "";
      if (!otherId) continue;
      const other = byId.get(otherId);
      if (!other) continue;
      const tpId = `tp:${feature.id}:${otherId}`;
      feature.touchpointIds.push(tpId);
      touchpoints.push({
        id: tpId,
        featureId: feature.id,
        kind: str(other.type) || "code",
        subKind: "",
        label: str(other.name) || otherId,
        summary: str(other.summary),
        evidence: str(other.filePath) ? [{ file: str(other.filePath) }] : [],
      });
      if (!seenSteps.has(otherId)) {
        seenSteps.add(otherId);
        steps.push({
          id: otherId,
          label: str(other.name) || otherId,
          summary: str(other.summary),
          file: str(other.filePath),
          role: str(other.type),
        });
      }
      links.push({ source: tpId, target: otherId, type: str(edge.type) || "traces", order: order++, touchpointId: tpId });
    }
  }
  return {
    version: str(data.version) || "1.0.0",
    kind: "feature-trace",
    projectName: projectName(data),
    summary: str(data.summary),
    features,
    touchpoints,
    steps,
    links,
  };
}

export function readFeatureTrace(raw: unknown): FeatureTraceDoc | null {
  const data = rec(raw);
  if (!data) return null;
  if (Array.isArray(data.features)) return fromTraceDocument(data);
  if (Array.isArray(data.nodes)) return fromCodeMapTrace(data);
  return null;
}

const ZONE_ORDER = ["user-devices", "home-network", "company-cloud", "other-companies", "other"];

function fromArchitectureDocument(data: Record<string, unknown>): ArchitectureDoc | null {
  const containers: ArchContainer[] = [];
  for (const item of list(data.containers)) {
    const row = rec(item);
    if (!row || !str(row.id) || !(str(row.name) || str(row.productName))) continue;
    const languages = list(row.languages)
      .map((lang) => (typeof lang === "string" ? lang : str(rec(lang)?.name)))
      .filter(Boolean);
    const offline = rec(row.offline);
    containers.push({
      id: str(row.id),
      name: str(row.name) || str(row.productName),
      productName: str(row.productName),
      zoneId: str(row.zoneId) || "project",
      external: row.external === true,
      purpose: factText(row.purpose),
      location: factText(row.location),
      languages,
      dataStored: factText(row.dataStored),
      offline: offline ? [str(offline.answer), str(offline.note)].filter(Boolean).join(". ") : factText(row.offline),
      confidence: str(row.confidence),
    });
  }
  if (!containers.length) return null;

  let zones: ArchZone[] = list(data.zones)
    .map(rec)
    .filter((z): z is Record<string, unknown> => Boolean(z && str(z.id)))
    .map((z) => ({ id: str(z.id), name: str(z.name) || str(z.id), kind: str(z.kind) || "other" }));
  if (!zones.length) zones = [{ id: "project", name: "This project", kind: "other" }];
  const known = new Set(zones.map((z) => z.id));
  for (const box of containers) {
    if (!known.has(box.zoneId)) {
      zones.push({ id: box.zoneId, name: box.zoneId, kind: "other" });
      known.add(box.zoneId);
    }
  }
  zones.sort((a, b) => {
    const ai = ZONE_ORDER.indexOf(a.kind);
    const bi = ZONE_ORDER.indexOf(b.kind);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });

  const connections: ArchConnection[] = [];
  for (const item of list(data.connections).concat(list(data.edges))) {
    const row = rec(item);
    if (!row) continue;
    const from = str(row.from) || str(row.source);
    const to = str(row.to) || str(row.target);
    if (!from || !to) continue;
    connections.push({
      id: str(row.id) || `${from}->${to}`,
      from,
      to,
      what: str(row.what) || str(row.description) || str(row.type),
      method: str(row.method),
      direction: str(row.direction) || "one-way",
      optional: row.optional === true,
      onDiagram: row.onDiagram !== false,
      confidence: str(row.confidence),
    });
  }

  const flowRec = rec(data.flow);
  const flowSteps = list(flowRec?.steps)
    .map(rec)
    .filter((s): s is Record<string, unknown> => Boolean(s && (str(s.text) || str(s.summary))))
    .map((s, i) => ({ order: typeof s.order === "number" ? s.order : i + 1, text: str(s.text) || str(s.summary) }));

  return {
    version: str(data.version) || "1.0.0",
    kind: "architecture",
    projectName: projectName(data),
    description: str(rec(data.project)?.description),
    summary: str(data.summary),
    zones,
    containers,
    connections,
    flow: flowSteps.length ? { name: str(flowRec?.name) || "How it fits together", steps: flowSteps } : null,
    unknowns: list(data.unknowns)
      .map(rec)
      .filter((u): u is Record<string, unknown> => Boolean(u && str(u.item)))
      .map((u) => ({ item: str(u.item), whereToLook: str(u.whereToLook) })),
    glossary: list(data.glossary)
      .map(rec)
      .filter((g): g is Record<string, unknown> => Boolean(g && str(g.term)))
      .map((g) => ({ term: str(g.term), plain: str(g.plain) })),
  };
}

function fromCodeMapArchitecture(data: Record<string, unknown>): ArchitectureDoc | null {
  const nodes = list(data.nodes).map(rec).filter((n): n is Record<string, unknown> => Boolean(n));
  const layers = list(data.layers).map(rec).filter((n): n is Record<string, unknown> => Boolean(n));
  const keep = new Set(["module", "service", "table", "resource", "endpoint", "config", "pipeline"]);
  const boxes = nodes.filter((n) => keep.has(str(n.type)) && str(n.id) && str(n.name));
  if (!boxes.length) return null;
  const zoneOf = new Map<string, string>();
  const zones: ArchZone[] = layers.map((layer) => {
    const id = str(layer.id) || str(layer.name);
    for (const nodeId of list(layer.nodeIds).map(str)) zoneOf.set(nodeId, id);
    return { id, name: str(layer.name) || id, kind: "other" };
  });
  if (!zones.length) zones.push({ id: "project", name: "This project", kind: "other" });
  const containers: ArchContainer[] = boxes.map((n) => ({
    id: str(n.id),
    name: str(n.name),
    productName: "",
    zoneId: zoneOf.get(str(n.id)) || zones[0].id,
    external: false,
    purpose: str(n.summary),
    location: str(n.filePath),
    languages: [],
    dataStored: "",
    offline: "",
    confidence: "",
  }));
  const connections: ArchConnection[] = list(data.edges)
    .map(rec)
    .filter((e): e is Record<string, unknown> => Boolean(e && str(e.source) && str(e.target)))
    .map((e) => ({
      id: `${str(e.source)}->${str(e.target)}`,
      from: str(e.source),
      to: str(e.target),
      what: str(e.description) || str(e.type),
      method: "",
      direction: str(e.direction) || "one-way",
      optional: false,
      onDiagram: true,
      confidence: "",
    }));
  return {
    version: str(data.version) || "1.0.0",
    kind: "architecture",
    projectName: projectName(data),
    description: str(rec(data.project)?.description),
    summary: str(data.summary) || str(rec(data.project)?.description),
    zones,
    containers,
    connections,
    flow: null,
    unknowns: [],
    glossary: [],
  };
}

export function readArchitecture(raw: unknown): ArchitectureDoc | null {
  const data = rec(raw);
  if (!data) return null;
  if (Array.isArray(data.containers)) return fromArchitectureDocument(data);
  if (Array.isArray(data.nodes)) return fromCodeMapArchitecture(data);
  return null;
}

export {
  UI_ELEMENT_KINDS,
  UI_KIND_LABEL,
  UI_SHAPE_KINDS,
  UI_WIDGET_KINDS,
  isUiElementKind,
  uiCanvasAgentGuide,
  type UiElementKind,
} from "./uiKinds.js";

/** A source location that draws, handles, or otherwise talks to a GUI item. */
export interface UiCodeRef {
  file: string;
  line?: number;
  /** Short label for the chip (function name, handler, etc.). */
  label: string;
  /** render | handler | state | style | other */
  role?: string;
}

export interface UiElement {
  id: string;
  pageId: string;
  /** Shape or widget kind — see UI_ELEMENT_KINDS in uiKinds.ts. */
  kind: string;
  label: string;
  text: string;
  purpose: string;
  x: number;
  y: number;
  w: number;
  h: number;
  file?: string;
  line?: number;
  /** Code that interacts with this element (handlers, state, render helpers). */
  refs?: UiCodeRef[];
}

export interface UiPage {
  id: string;
  name: string;
  route: string;
  purpose: string;
  width: number;
  height: number;
  file?: string;
  line?: number;
  /** Code that loads or routes to this page. */
  refs?: UiCodeRef[];
  elements: UiElement[];
}

/** GUI pages and their layout (ui-canvas.json). */
export interface UiCanvasDoc {
  version: string;
  kind: "ui-canvas";
  projectName: string;
  hasGui: boolean;
  summary: string;
  pages: UiPage[];
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Keep sign (needed for lines/shapes); only enforce a minimum absolute size. */
function signedDim(value: unknown, fallback: number, minAbs: number): number {
  const n = num(value, fallback);
  if (n === 0) return minAbs;
  const abs = Math.abs(n);
  if (abs < minAbs) return n < 0 ? -minAbs : minAbs;
  return n;
}

export function readUiCanvas(raw: unknown): UiCanvasDoc | null {
  const data = rec(raw);
  if (!data || !Array.isArray(data.pages)) return null;
  const pages: UiPage[] = [];
  for (const item of list(data.pages)) {
    const row = rec(item);
    const id = row ? str(row.id) : "";
    if (!row || !id) continue;
    const width = Math.max(120, num(row.width, 1280));
    const height = Math.max(120, num(row.height, 800));
    const elements: UiElement[] = [];
    for (const el of list(row.elements)) {
      const e = rec(el);
      const elId = e ? str(e.id) : "";
      if (!e || !elId) continue;
      const refs: UiCodeRef[] = [];
      for (const rawRef of list(e.refs)) {
        const ref = rec(rawRef);
        const file = ref ? str(ref.file) : "";
        if (!ref || !file) continue;
        refs.push({
          file,
          label: str(ref.label) || str(ref.name) || file,
          ...(typeof ref.line === "number" ? { line: ref.line } : {}),
          ...(str(ref.role) ? { role: str(ref.role) } : {}),
        });
      }
      elements.push({
        id: elId,
        pageId: id,
        kind: str(e.kind) || "other",
        label: str(e.label) || str(e.name) || elId,
        text: str(e.text),
        purpose: str(e.purpose) || str(e.summary),
        x: num(e.x, 0),
        y: num(e.y, 0),
        // Preserve negative w/h so lines can run \, /, or any direction.
        w: signedDim(e.w, 160, str(e.kind) === "line" ? 1 : 8),
        h: signedDim(e.h, 40, str(e.kind) === "line" ? 1 : 8),
        ...(str(e.file) ? { file: str(e.file) } : {}),
        ...(typeof e.line === "number" ? { line: e.line } : {}),
        ...(refs.length ? { refs } : {}),
      });
    }
    const pageRefs: UiCodeRef[] = [];
    for (const rawRef of list(row.refs)) {
      const ref = rec(rawRef);
      const file = ref ? str(ref.file) : "";
      if (!ref || !file) continue;
      pageRefs.push({
        file,
        label: str(ref.label) || str(ref.name) || file,
        ...(typeof ref.line === "number" ? { line: ref.line } : {}),
        ...(str(ref.role) ? { role: str(ref.role) } : {}),
      });
    }
    pages.push({
      id,
      name: str(row.name) || str(row.label) || id,
      route: str(row.route),
      purpose: str(row.purpose) || str(row.summary),
      width,
      height,
      ...(str(row.file) ? { file: str(row.file) } : {}),
      ...(typeof row.line === "number" ? { line: row.line } : {}),
      ...(pageRefs.length ? { refs: pageRefs } : {}),
      elements,
    });
  }
  return {
    version: str(data.version) || "1.0.0",
    kind: "ui-canvas",
    projectName: projectName(data),
    hasGui: data.hasGui === false ? false : pages.length > 0,
    summary: str(data.summary),
    pages,
  };
}

/** Mermaid flowchart of the containers that are drawn on the diagram. */
export function architectureMermaid(doc: ArchitectureDoc): string {
  const names = new Map(doc.containers.map((c) => [c.id, c.name.replace(/"/g, "'")]));
  const lines = ["flowchart LR"];
  const drawn = doc.connections.filter((c) => c.onDiagram && names.has(c.from) && names.has(c.to)).slice(0, 12);
  const used = new Set<string>();
  for (const link of drawn) {
    used.add(link.from);
    used.add(link.to);
  }
  for (const id of used) lines.push(`  ${safeId(id)}["${names.get(id)}"]`);
  for (const link of drawn) {
    const arrow = link.direction === "two-way" || link.direction === "bidirectional" ? "<-->" : "-->";
    const label = (link.what || link.method).replace(/"/g, "'").slice(0, 80);
    lines.push(`  ${safeId(link.from)} ${arrow}${label ? `|"${label}"|` : ""} ${safeId(link.to)}`);
  }
  return lines.join("\n");
}

function safeId(id: string): string {
  const cleaned = id.replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}
