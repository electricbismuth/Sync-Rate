/**
 * Build a real PluginContext for registry snapshots and Sync Up.
 */
import fs from "node:fs";
import path from "node:path";
import type { GraphStore } from "@sync-rate/graph-store";
import type { PluginContext } from "@sync-rate/plugin-sdk";
import type { KnowledgeGraph } from "@sync-rate/schema/types";

const MAX_SOURCE_BYTES = 500_000;

function insideRoot(root: string, target: string): boolean {
  const base = path.resolve(root);
  const full = path.resolve(target);
  return full === base || full.startsWith(base + path.sep);
}

function resolveDataDir(projectRoot: string): string {
  const preferred = path.join(projectRoot, ".sync-rate");
  if (fs.existsSync(preferred)) return preferred;
  return preferred;
}

/** Load optional JSON graph files from .sync-rate into a graphs map. */
function loadLocalGraphs(dataDir: string): PluginContext["graphs"] {
  const graphs: PluginContext["graphs"] = {};
  if (!fs.existsSync(dataDir)) return graphs;
  const map: Array<[string, string]> = [
    ["code-map.json", "knowledge"],
    ["flows-graph.json", "domain"],
    ["architecture.json", "architecture"],
    ["feature-trace.json", "feature-trace"],
    ["ui-canvas.json", "ui"],
    ["dataflow.json", "dataflow"],
  ];
  for (const [file, kind] of map) {
    const full = path.join(dataDir, file);
    if (!fs.existsSync(full)) continue;
    try {
      graphs[kind] = JSON.parse(fs.readFileSync(full, "utf8")) as KnowledgeGraph | Record<string, unknown>;
    } catch {
      /* skip bad JSON */
    }
  }
  return graphs;
}

export function buildPluginContext(opts: {
  projectRoot: string;
  projectId?: string;
  projectName?: string;
  store?: GraphStore;
}): PluginContext {
  const projectRoot = path.resolve(opts.projectRoot || "");
  const dataDir = resolveDataDir(projectRoot);
  const graphs = loadLocalGraphs(dataDir);

  const ctx: PluginContext = {
    projectPath: projectRoot || "",
    projectId: opts.projectId,
    projectName: opts.projectName || (projectRoot ? path.basename(projectRoot) : undefined),
    graphs,
  };

  if (opts.store && opts.projectId) {
    const store = opts.store;
    const projectId = opts.projectId;
    ctx.queryNodes = (kind, nodeType) => store.queryNodes(projectId, kind, nodeType);
    ctx.queryEdges = (kind) => store.queryEdges(projectId, kind);
  }

  if (projectRoot && fs.existsSync(projectRoot)) {
    ctx.readFile = async (relPath: string) => {
      const rel = String(relPath || "").replace(/\\/g, "/");
      if (!rel || rel.includes("\0") || path.isAbsolute(rel)) throw new Error("invalid file");
      const full = path.resolve(projectRoot, rel);
      if (!insideRoot(projectRoot, full) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
        throw new Error("file not found");
      }
      const stat = fs.statSync(full);
      if (stat.size > MAX_SOURCE_BYTES) throw new Error("file is too large to preview");
      return { file: rel, text: fs.readFileSync(full, "utf8") };
    };
  }

  return ctx;
}
