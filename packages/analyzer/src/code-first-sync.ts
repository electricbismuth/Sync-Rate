import fs from "node:fs";
import path from "node:path";
import { scanProjectInventory, type Inventory } from "./inventory.js";
import { buildStaticCodeMap, type ScannerKind } from "./static-code-map.js";
import type { KnowledgeGraph } from "@sync-rate/schema/types";

export interface CodeFirstSyncOptions {
  projectRoot: string;
  dataDirName?: string;
  projectName?: string;
  /** Override SYNC_RATE_SCANNER. Default: legacy (existing Sync Rate scanner). */
  scanner?: ScannerKind;
}

export interface CodeFirstSyncResult {
  dataDir: string;
  inventory: Inventory;
  knowledgeGraph: KnowledgeGraph;
  agentTasks: Array<"flows" | "feature-trace" | "architecture" | "summaries">;
  notes: string[];
  scanner: ScannerKind;
}

function resolveDataDir(projectRoot: string, preferred = ".sync-rate"): string {
  const next = path.join(projectRoot, preferred);
  fs.mkdirSync(next, { recursive: true });
  return next;
}

function writeJson(file: string, data: unknown): void {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/**
 * Code-first sync: inventory + structural Code Map with zero agent tokens.
 * Returns which agent-capable jobs should run next (Flows, Feature Trace, …).
 */
export function runCodeFirstSync(options: CodeFirstSyncOptions): CodeFirstSyncResult {
  const dataDir = resolveDataDir(options.projectRoot, options.dataDirName);
  const notes: string[] = [];
  const inventory = scanProjectInventory(options.projectRoot);
  writeJson(path.join(dataDir, "inventory.json"), inventory);
  notes.push(`Inventory: ${inventory.items.length} items (${inventory.counts.ui} UI, ${inventory.counts.code} code).`);

  const { graph, dataFlow, fileCount, edgeCount, scanner } = buildStaticCodeMap(options.projectRoot, {
    projectName: options.projectName,
    scanner: options.scanner,
  });
  writeJson(path.join(dataDir, "code-map.json"), graph);
  writeJson(path.join(dataDir, "dataflow.json"), dataFlow);
  const classes = graph.nodes.filter((n) => n.type === "class").length;
  const functions = graph.nodes.filter((n) => n.type === "function").length;
  const variables = graph.nodes.filter((n) => n.type === "variable").length;
  notes.push(
    `Code Map (${scanner}): ${fileCount} files, ${classes} classes, ${functions} functions, ${variables} variables, ${edgeCount} edges (deterministic).`,
  );

  writeJson(path.join(dataDir, "meta.json"), {
    lastAnalyzedAt: new Date().toISOString(),
    version: "sync-rate-0.1",
    analyzedFiles: fileCount,
    mode: "code-first",
    scanner,
    agentPending: ["flows", "feature-trace", "architecture", "summaries"],
  });

  return {
    dataDir,
    inventory,
    knowledgeGraph: graph,
    agentTasks: ["flows", "feature-trace", "architecture", "summaries"],
    notes,
    scanner,
  };
}
