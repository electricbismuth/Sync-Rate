/**
 * Discover drop-in plugins under the repo plugins directory
 * (each folder's plugin.json). Healthy plugins are registered; broken ones
 * are listed with an error for Settings.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PluginManifest, PluginRegistry, SyncRatePlugin } from "@sync-rate/plugin-sdk";

function repoRootFromSidecar(): string {
  // packages/sidecar/src → repo root
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../..");
}

function readManifest(file: string): PluginManifest {
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  const id = String(raw.id || "").trim();
  const name = String(raw.name || "").trim();
  const version = String(raw.version || "").trim();
  const entry = String(raw.entry || "").trim();
  const mount = String(raw.mount || "").trim();
  const viewId = String(raw.viewId || "").trim();
  if (!id || !name || !version || !entry || !mount || !viewId) {
    throw new Error("plugin.json needs id, name, version, entry, mount, and viewId");
  }
  const syncPhaseRaw =
    raw.syncPhase && typeof raw.syncPhase === "object" && !Array.isArray(raw.syncPhase)
      ? (raw.syncPhase as Record<string, unknown>)
      : null;
  const modeRaw = syncPhaseRaw ? String(syncPhaseRaw.mode || "").trim() : "";
  const syncPhase = syncPhaseRaw
    ? {
        id: String(syncPhaseRaw.id || "").trim(),
        label: String(syncPhaseRaw.label || "").trim(),
        hint: String(syncPhaseRaw.hint || "").trim() || undefined,
        mode: modeRaw === "agent" || modeRaw === "skeleton" ? (modeRaw as "agent" | "skeleton") : undefined,
      }
    : undefined;
  if (syncPhase && (!syncPhase.id || !syncPhase.label)) {
    throw new Error("syncPhase needs id and label when present");
  }
  return {
    id,
    name,
    version,
    entry,
    mount,
    viewId,
    ...(typeof raw.dashboard === "string" && raw.dashboard ? { dashboard: raw.dashboard } : {}),
    ...(typeof raw.graphKind === "string" && raw.graphKind ? { graphKind: raw.graphKind } : {}),
    ...(typeof raw.dataFile === "string" && raw.dataFile ? { dataFile: raw.dataFile } : {}),
    ...(syncPhase ? { syncPhase } : {}),
  };
}

function pickPluginExport(mod: Record<string, unknown>): SyncRatePlugin {
  if (mod.default && typeof mod.default === "object") {
    const d = mod.default as SyncRatePlugin;
    if (d.id && d.name && d.version) return d;
  }
  for (const value of Object.values(mod)) {
    if (!value || typeof value !== "object") continue;
    const p = value as SyncRatePlugin;
    if (typeof p.id === "string" && typeof p.name === "string" && typeof p.version === "string") return p;
  }
  throw new Error("entry module must export a SyncRatePlugin (default or named)");
}

/** Scan plugins/ and register each package; failures become broken health rows. */
export async function loadDropInPlugins(
  registry: PluginRegistry,
  pluginsDir = path.join(repoRootFromSidecar(), "plugins"),
): Promise<void> {
  if (!fs.existsSync(pluginsDir) || !fs.statSync(pluginsDir).isDirectory()) return;

  const folders = fs
    .readdirSync(pluginsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules")
    .map((d) => d.name)
    .sort();

  for (const folder of folders) {
    const dir = path.join(pluginsDir, folder);
    const manifestPath = path.join(dir, "plugin.json");
    let manifest: PluginManifest | null = null;
    try {
      if (!fs.existsSync(manifestPath)) {
        throw new Error("missing plugin.json");
      }
      manifest = readManifest(manifestPath);
      const entryPath = path.resolve(dir, manifest.entry);
      if (!fs.existsSync(entryPath)) {
        throw new Error(`entry not found: ${manifest.entry}`);
      }
      const mod = (await import(pathToFileURL(entryPath).href)) as Record<string, unknown>;
      const plugin = pickPluginExport(mod);
      if (plugin.id !== manifest.id) {
        throw new Error(`plugin id mismatch: manifest ${manifest.id} vs export ${plugin.id}`);
      }
      registry.register(plugin, {
        mount: manifest.mount,
        viewId: manifest.viewId,
        graphKind: manifest.graphKind,
        dataFile: manifest.dataFile,
        folder,
        syncPhase: manifest.syncPhase,
        enabled: true,
      });
    } catch (err) {
      const id = manifest?.id || `broken.${folder}`;
      const name = manifest?.name || folder;
      const version = manifest?.version || "0.0.0";
      try {
        registry.markBroken({
          id,
          name,
          version,
          status: "broken",
          enabled: true,
          error: err instanceof Error ? err.message : String(err),
          mount: manifest?.mount,
          viewId: manifest?.viewId,
          graphKind: manifest?.graphKind,
          dataFile: manifest?.dataFile,
          folder,
          syncPhase: manifest?.syncPhase,
        });
      } catch {
        /* duplicate broken id — ignore */
      }
    }
  }
}

export function resolvePluginsDir(): string {
  return path.join(repoRootFromSidecar(), "plugins");
}
