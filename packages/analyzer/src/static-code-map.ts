import fs from "node:fs";
import path from "node:path";
import type { DataFlowGraph } from "@sync-rate/schema/dataflow";
import type { GraphEdge, GraphNode, KnowledgeGraph, Layer } from "@sync-rate/schema/types";
import { buildSymbolGraph, scanSource, type SourceScanner } from "./symbols.js";
import { scanSourceTreeSitter, treeSitterSupports } from "./tree-sitter-scan.js";

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", "coverage",
  ".sync-rate", "vendor",
]);

/** Source files the code-first scan reads for the Code Map and data flow. */
const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|py|kt|kts|java|cs|c|h|cc|cpp|cxx|hpp|hxx|go|rs|rb|lua)$/i;

/** Which front-end parses each file into FileScan. Legacy stays default until Tree-sitter earns the crown. */
export type ScannerKind = "legacy" | "tree-sitter";

export function resolveScannerKind(preferred?: ScannerKind): ScannerKind {
  if (preferred) return preferred;
  const env = process.env.SYNC_RATE_SCANNER?.trim().toLowerCase();
  if (env === "tree-sitter" || env === "treesitter" || env === "ts") return "tree-sitter";
  return "legacy";
}

/**
 * Tree-sitter when it supports the file; otherwise the existing Sync Rate scanner.
 * Keeps Kotlin/C/C++ (and any parse failure) on the legacy path.
 */
export function createScanner(kind: ScannerKind = resolveScannerKind()): SourceScanner {
  if (kind !== "tree-sitter") return scanSource;
  return (filePath, text) => {
    if (!treeSitterSupports(filePath)) return scanSource(filePath, text);
    return scanSourceTreeSitter(filePath, text) ?? scanSource(filePath, text);
  };
}
const IMPORT_RE = /(?:import\s+(?:type\s+)?(?:[\s\S]*?)\s+from\s+|require\s*\(|from\s+)['"]([^'"]+)['"]/g;

export interface StaticScanResult {
  graph: KnowledgeGraph;
  dataFlow: DataFlowGraph;
  fileCount: number;
  edgeCount: number;
  scanner: ScannerKind;
}

export interface StaticCodeMapOptions {
  projectName?: string;
  /** Override SYNC_RATE_SCANNER. Default: legacy. */
  scanner?: ScannerKind;
}

function walk(dir: string, out: string[], root: string): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out, root);
    else if (CODE_EXT.test(entry.name)) out.push(path.relative(root, full).replace(/\\/g, "/"));
  }
}

function guessLayer(filePath: string): string {
  const p = filePath.toLowerCase();
  if (/(^|\/)(test|tests|__tests__|spec)(\/|$)/.test(p)) return "tests";
  if (/(^|\/)(docs?|readme)/.test(p)) return "documentation";
  if (/\.(json|ya?ml|toml|env)/.test(p) || /(^|\/)config(\/|$)/.test(p)) return "config";
  if (/(^|\/)(components?|ui|views?|pages?|screens?)(\/|$)/.test(p) || /\.tsx$/.test(p)) return "ui";
  if (/(^|\/)(db|data|models?|schema|migrations?)(\/|$)/.test(p)) return "data";
  if (/(^|\/)(api|routes?|controllers?|handlers?)(\/|$)/.test(p)) return "api";
  if (/(^|\/)(services?|domain|core|lib)(\/|$)/.test(p)) return "service";
  return "utility";
}

function resolveImport(fromFile: string, spec: string, files: Set<string>): string | null {
  if (!spec.startsWith(".")) return null;
  const dir = path.posix.dirname(fromFile);
  const base = path.posix.normalize(path.posix.join(dir, spec));
  const candidates = [
    base,
    `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.jsx`, `${base}.mjs`,
    `${base}.py`, `${base}.kt`, `${base}.kts`, `${base}.java`, `${base}.cs`,
    `${base}.c`, `${base}.h`, `${base}.cc`, `${base}.cpp`, `${base}.go`, `${base}.rs`,
    `${base}.lua`, `${base}.rb`,
    `${base}/index.ts`, `${base}/index.tsx`, `${base}/index.js`,
    `${base}/__init__.py`,
  ];
  for (const c of candidates) {
    if (files.has(c)) return c;
  }
  return null;
}

/**
 * Build a structural Code Map from the filesystem, import edges, and the
 * classes, functions, and variables declared in each file.
 * No LLM — agent later enriches Flows / Feature Trace.
 */
export function buildStaticCodeMap(projectRoot: string, projectNameOrOptions?: string | StaticCodeMapOptions): StaticScanResult {
  const options: StaticCodeMapOptions = typeof projectNameOrOptions === "string"
    ? { projectName: projectNameOrOptions }
    : projectNameOrOptions ?? {};
  const scannerKind = resolveScannerKind(options.scanner);
  const scan = createScanner(scannerKind);

  const relFiles: string[] = [];
  walk(projectRoot, relFiles, projectRoot);
  const fileSet = new Set(relFiles);
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const layerBuckets = new Map<string, string[]>();
  const sources: Array<{ filePath: string; text: string }> = [];

  for (const filePath of relFiles) {
    const id = `file:${filePath}`;
    const layer = guessLayer(filePath);
    nodes.push({
      id,
      type: "file",
      name: path.posix.basename(filePath),
      filePath,
      summary: `Source file ${filePath}`,
      tags: [layer],
      complexity: "simple",
    });
    const bucket = layerBuckets.get(layer) ?? [];
    bucket.push(id);
    layerBuckets.set(layer, bucket);

    let text = "";
    try {
      text = fs.readFileSync(path.join(projectRoot, filePath), "utf8");
    } catch {
      continue;
    }
    sources.push({ filePath, text });
    IMPORT_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((match = IMPORT_RE.exec(text))) {
      const resolved = resolveImport(filePath, match[1], fileSet);
      if (!resolved || seen.has(resolved)) continue;
      seen.add(resolved);
      edges.push({
        source: id,
        target: `file:${resolved}`,
        type: "imports",
        direction: "forward",
        weight: 1,
      });
    }
  }

  const symbols = buildSymbolGraph(sources, { scan });
  nodes.push(...symbols.nodes);
  edges.push(...symbols.edges);
  for (const node of symbols.nodes) {
    if (!node.filePath) continue;
    const layer = guessLayer(node.filePath);
    const bucket = layerBuckets.get(layer) ?? [];
    bucket.push(node.id);
    layerBuckets.set(layer, bucket);
  }

  const layers: Layer[] = [...layerBuckets.entries()].map(([id, nodeIds]) => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    description: `${id} layer (code-first)`,
    nodeIds,
  }));

  const name = options.projectName || path.basename(projectRoot);
  const graph: KnowledgeGraph = {
    version: "1.0.0",
    kind: "codebase",
    project: {
      name,
      languages: detectLanguages(relFiles),
      frameworks: [],
      description: `Code-first map of ${name}`,
      analyzedAt: new Date().toISOString(),
      gitCommitHash: "",
    },
    nodes,
    edges,
    layers,
    tour: [],
  };

  return {
    graph,
    dataFlow: symbols.dataFlow,
    fileCount: relFiles.length,
    edgeCount: edges.length,
    scanner: scannerKind,
  };
}

function detectLanguages(files: string[]): string[] {
  const set = new Set<string>();
  for (const f of files) {
    if (/\.tsx?$/i.test(f)) set.add("TypeScript");
    else if (/\.jsx?$|\.mjs$|\.cjs$/i.test(f)) set.add("JavaScript");
    else if (/\.py$/i.test(f)) set.add("Python");
    else if (/\.kt$|\.kts$/i.test(f)) set.add("Kotlin");
    else if (/\.java$/i.test(f)) set.add("Java");
    else if (/\.cs$/i.test(f)) set.add("C#");
    else if (/\.(c|h)$/i.test(f)) set.add("C");
    else if (/\.(cc|cpp|cxx|hpp|hxx)$/i.test(f)) set.add("C++");
    else if (/\.go$/i.test(f)) set.add("Go");
    else if (/\.rs$/i.test(f)) set.add("Rust");
    else if (/\.rb$/i.test(f)) set.add("Ruby");
    else if (/\.lua$/i.test(f)) set.add("Lua");
  }
  return [...set];
}
