/** Sync Rate graph model — node/edge vocabulary for maps stored in `.sync-rate/`. */

export type NodeType =
  | "file"
  | "function"
  | "class"
  | "variable"
  | "module"
  | "concept"
  | "config"
  | "document"
  | "service"
  | "table"
  | "endpoint"
  | "pipeline"
  | "schema"
  | "resource"
  | "domain"
  | "flow"
  | "step"
  | "article"
  | "entity"
  | "topic"
  | "claim"
  | "source"
  | "page"
  | "screen"
  | "component"
  | "componentSet"
  | "instance"
  | "token";

export type EdgeType =
  | "imports"
  | "exports"
  | "contains"
  | "inherits"
  | "implements"
  | "calls"
  | "subscribes"
  | "publishes"
  | "middleware"
  | "reads_from"
  | "writes_to"
  | "transforms"
  | "validates"
  | "depends_on"
  | "tested_by"
  | "configures"
  | "related"
  | "similar_to"
  | "deploys"
  | "serves"
  | "provisions"
  | "triggers"
  | "migrates"
  | "documents"
  | "routes"
  | "defines_schema"
  | "contains_flow"
  | "flow_step"
  | "cross_domain"
  | "cites"
  | "contradicts"
  | "builds_on"
  | "exemplifies"
  | "categorized_under"
  | "authored_by"
  | "instance_of"
  | "variant_of"
  | "uses_token";

export interface DomainMeta {
  entities?: string[];
  businessRules?: string[];
  crossDomainInteractions?: string[];
  entryPoint?: string;
  entryType?: "http" | "cli" | "event" | "cron" | "manual"; // how the flow starts
  inventoryIds?: string[];
}

export interface KnowledgeMeta {
  wikilinks?: string[];
  backlinks?: string[];
  category?: string;
  content?: string;
}

export interface GraphNode {
  id: string;
  type: NodeType;
  name: string;
  filePath?: string;
  lineRange?: [number, number];
  summary: string;
  tags: string[];
  complexity: "simple" | "moderate" | "complex";
  languageNotes?: string;
  domainMeta?: DomainMeta;
  knowledgeMeta?: KnowledgeMeta;
  layoutPosition?: { x: number; y: number };
  userEdited?: boolean;
  io?: import("./dataflow/types.js").FunctionIO;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: EdgeType;
  direction: "forward" | "backward" | "bidirectional"; // edge travel
  description?: string;
  weight: number;
}

export interface Layer {
  id: string;
  name: string;
  description: string;
  nodeIds: string[];
  layoutPosition?: { x: number; y: number };
}

export interface TourStep {
  order: number;
  title: string;
  description: string;
  nodeIds: string[];
  languageLesson?: string;
}

export interface ProjectMeta {
  name: string;
  languages: string[];
  frameworks: string[];
  description: string;
  analyzedAt: string;
  gitCommitHash: string;
}

export interface KnowledgeGraph {
  version: string;
  kind?: "codebase" | "knowledge" | "design";
  project: ProjectMeta;
  nodes: GraphNode[];
  edges: GraphEdge[];
  layers: Layer[];
  tour: TourStep[];
}

export interface ThemeConfig {
  presetId: string;
  accentId: string;
}

export interface AnalysisMeta {
  lastAnalyzedAt: string;
  gitCommitHash: string;
  version: string;
  analyzedFiles: number;
  theme?: ThemeConfig;
}
