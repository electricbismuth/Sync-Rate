/**
 * Write starter JSON docs for drop-in plugin Sync Up skeleton phases.
 * Prefer plugin.syncPhaseHandlers.buildSkeleton; this is only a generic fallback.
 */
import fs from "node:fs";
import path from "node:path";
import type { PluginSyncPhaseHandlers } from "@sync-rate/plugin-sdk";

export interface PluginSkeletonSpec {
  id: string;
  label: string;
  dataFile: string;
  graphKind: string;
  pluginId: string;
  hint?: string;
  mode?: "skeleton" | "agent";
  handlers?: PluginSyncPhaseHandlers;
}

function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/** Generic empty starter when the plugin does not supply buildSkeleton. */
export function buildFallbackSkeletonDoc(graphKind: string, projectName: string): Record<string, unknown> {
  return {
    version: "1.0.0",
    kind: graphKind,
    projectName,
    summary: `Starter ${graphKind} document from Sync Up.`,
    items: [],
  };
}

/** Write the plugin data file under .sync-rate and return a short status message. */
export function writePluginSkeleton(
  dataDir: string,
  spec: Pick<PluginSkeletonSpec, "dataFile" | "graphKind" | "label" | "handlers">,
  projectName: string,
): { file: string; message: string } {
  const doc =
    spec.handlers?.buildSkeleton?.(projectName) ?? buildFallbackSkeletonDoc(spec.graphKind, projectName);
  const file = path.join(dataDir, spec.dataFile);
  writeJson(file, doc);
  return { file, message: `Wrote starter ${spec.label} → ${spec.dataFile}` };
}
