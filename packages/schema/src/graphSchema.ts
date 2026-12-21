import { z } from "zod";
import type { KnowledgeGraph } from "./types.js";

const NODE_TYPES = [
  "file", "function", "class", "variable", "module", "concept",
  "config", "document", "service", "table", "endpoint",
  "pipeline", "schema", "resource",
  "domain", "flow", "step",
  "article", "entity", "topic", "claim", "source",
  "page", "screen", "component", "componentSet", "instance", "token",
] as const;

const EDGE_TYPES = [
  "imports", "exports", "contains", "inherits", "implements",
  "calls", "subscribes", "publishes", "middleware",
  "reads_from", "writes_to", "transforms", "validates",
  "depends_on", "tested_by", "configures",
  "related", "similar_to",
  "deploys", "serves", "provisions", "triggers",
  "migrates", "documents", "routes", "defines_schema",
  "contains_flow", "flow_step", "cross_domain",
  "cites", "contradicts", "builds_on", "exemplifies", "categorized_under", "authored_by",
  "instance_of", "variant_of", "uses_token",
] as const;

const NODE_ALIASES: Record<string, string> = {
  func: "function", fn: "function", method: "function",
  var: "variable", const: "variable", let: "variable", field: "variable", param: "variable", local: "variable",
  interface: "class", struct: "class",
  mod: "module", pkg: "module", package: "module",
  container: "service", deployment: "service",
  doc: "document", readme: "document",
  route: "endpoint", api: "endpoint",
  setting: "config", env: "config",
  business_domain: "domain", business_flow: "flow", task: "step",
  componentset: "componentSet",
};

const EDGE_ALIASES: Record<string, string> = {
  import: "imports", export: "exports", contain: "contains",
  call: "calls", depend: "depends_on", depends: "depends_on",
  uses: "depends_on", reads: "reads_from", writes: "writes_to",
};

export interface GraphIssue {
  level: "auto-corrected" | "dropped" | "fatal";
  category: string;
  message: string;
  path?: string;
}

export interface ValidationResult {
  success: boolean;
  data?: KnowledgeGraph;
  errors?: string[];
  issues: GraphIssue[];
  fatal?: string;
}

const ProjectMetaSchema = z.object({
  name: z.string().default("project"),
  languages: z.array(z.string()).default([]),
  frameworks: z.array(z.string()).default([]),
  description: z.string().default(""),
  analyzedAt: z.string().default(() => new Date().toISOString()),
  gitCommitHash: z.string().default(""),
});

const GraphNodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(NODE_TYPES),
  name: z.string().default(""),
  filePath: z.string().optional(),
  lineRange: z.tuple([z.number(), z.number()]).optional(),
  summary: z.string().default(""),
  tags: z.array(z.string()).default([]),
  complexity: z.enum(["simple", "moderate", "complex"]).default("simple"),
  languageNotes: z.string().optional(),
  domainMeta: z.record(z.string(), z.unknown()).optional(),
  knowledgeMeta: z.record(z.string(), z.unknown()).optional(),
  layoutPosition: z.object({ x: z.number(), y: z.number() }).optional(),
  userEdited: z.boolean().optional(),
  io: z.unknown().optional(),
}).passthrough();

const GraphEdgeSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  type: z.enum(EDGE_TYPES),
  direction: z.enum(["forward", "backward", "bidirectional"]).default("forward"),
  description: z.string().optional(),
  weight: z.number().min(0).max(1).default(1),
}).passthrough();

const LayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().default(""),
  description: z.string().default(""),
  nodeIds: z.array(z.string()).default([]),
  layoutPosition: z.object({ x: z.number(), y: z.number() }).optional(),
}).passthrough();

const TourStepSchema = z.object({
  order: z.number().default(0),
  title: z.string().default(""),
  description: z.string().default(""),
  nodeIds: z.array(z.string()).default([]),
  languageLesson: z.string().optional(),
}).passthrough();

function aliasType(value: unknown, table: Record<string, string>): unknown {
  if (typeof value !== "string") return value;
  const key = value.trim();
  const lower = key.toLowerCase();
  return table[lower] ?? table[key] ?? key;
}

/** Normalize LLM alias node/edge types into canonical Sync Rate enums. */
export function normalizeGraph(data: unknown): unknown {
  if (typeof data !== "object" || data === null) return data;
  const d = { ...(data as Record<string, unknown>) };
  if (Array.isArray(d.nodes)) {
    d.nodes = d.nodes.map((node) => {
      if (!node || typeof node !== "object") return node;
      const n = { ...(node as Record<string, unknown>) };
      n.type = aliasType(n.type, NODE_ALIASES);
      if (typeof n.name !== "string") n.name = String(n.id ?? "node");
      if (typeof n.summary !== "string") n.summary = "";
      if (!Array.isArray(n.tags)) n.tags = [];
      if (!n.complexity) n.complexity = "simple";
      return n;
    });
  }
  if (Array.isArray(d.edges)) {
    d.edges = d.edges.map((edge) => {
      if (!edge || typeof edge !== "object") return edge;
      const e = { ...(edge as Record<string, unknown>) };
      e.type = aliasType(e.type, EDGE_ALIASES);
      if (!e.direction) e.direction = "forward";
      if (typeof e.weight !== "number") e.weight = 1;
      return e;
    });
  }
  if (!Array.isArray(d.layers)) d.layers = [];
  if (!Array.isArray(d.tour)) d.tour = [];
  if (!d.version) d.version = "1.0.0";
  return d;
}

function dropBad<T>(
  items: unknown[],
  parse: (item: unknown) => { success: true; data: T } | { success: false; error: string },
  issues: GraphIssue[],
  path: string,
): T[] {
  const out: T[] = [];
  items.forEach((item, i) => {
    const result = parse(item);
    if (result.success) out.push(result.data);
    else {
      issues.push({
        level: "dropped",
        category: "invalid-item",
        message: result.error,
        path: `${path}[${i}]`,
      });
    }
  });
  return out;
}

/** Validate and auto-fix a knowledge / domain / architecture graph JSON. */
export function validateGraph(data: unknown): ValidationResult {
  const issues: GraphIssue[] = [];
  if (typeof data !== "object" || data === null) {
    const fatal = "Invalid input: not an object";
    return { success: false, issues: [], fatal, errors: [fatal] };
  }

  const normalized = normalizeGraph(data) as Record<string, unknown>;
  for (const key of ["nodes", "edges", "layers", "tour"] as const) {
    if (key in normalized && normalized[key] !== undefined && !Array.isArray(normalized[key])) {
      const fatal = `"${key}" must be an array when present`;
      return { success: false, issues: [{ level: "fatal", category: "invalid-collection", message: fatal, path: key }], fatal, errors: [fatal] };
    }
  }

  const projectResult = ProjectMetaSchema.safeParse(normalized.project ?? {});
  if (!projectResult.success) {
    const fatal = "Missing or invalid project metadata";
    return { success: false, issues: [{ level: "fatal", category: "project", message: fatal }], fatal, errors: [fatal] };
  }

  const nodes = dropBad(Array.isArray(normalized.nodes) ? normalized.nodes : [], (item) => {
    const r = GraphNodeSchema.safeParse(item);
    return r.success ? { success: true, data: r.data } : { success: false, error: r.error.issues[0]?.message ?? "bad node" };
  }, issues, "nodes");

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = dropBad(Array.isArray(normalized.edges) ? normalized.edges : [], (item) => {
    const r = GraphEdgeSchema.safeParse(item);
    if (!r.success) return { success: false, error: r.error.issues[0]?.message ?? "bad edge" };
    if (!nodeIds.has(r.data.source) || !nodeIds.has(r.data.target)) {
      return { success: false, error: "edge endpoints missing from nodes" };
    }
    return { success: true, data: r.data };
  }, issues, "edges");

  const layers = dropBad(Array.isArray(normalized.layers) ? normalized.layers : [], (item) => {
    const r = LayerSchema.safeParse(item);
    return r.success ? { success: true, data: r.data } : { success: false, error: "bad layer" };
  }, issues, "layers");

  const tour = dropBad(Array.isArray(normalized.tour) ? normalized.tour : [], (item) => {
    const r = TourStepSchema.safeParse(item);
    return r.success ? { success: true, data: r.data } : { success: false, error: "bad tour step" };
  }, issues, "tour");

  const graph: KnowledgeGraph = {
    version: typeof normalized.version === "string" ? normalized.version : "1.0.0",
    kind: normalized.kind === "knowledge" || normalized.kind === "design" ? normalized.kind : "codebase",
    project: projectResult.data,
    nodes: nodes as KnowledgeGraph["nodes"],
    edges: edges as KnowledgeGraph["edges"],
    layers: layers as KnowledgeGraph["layers"],
    tour: tour as KnowledgeGraph["tour"],
  };

  if (issues.length) {
    issues.push({
      level: "auto-corrected",
      category: "summary",
      message: `Accepted graph with ${issues.length} correction(s)`,
    });
  }

  return {
    success: true,
    data: graph,
    issues,
    errors: issues.length ? issues.map((i) => i.message) : undefined,
  };
}

export const EdgeTypeSchema = z.enum(EDGE_TYPES);
export const NodeTypeSchema = z.enum(NODE_TYPES);
