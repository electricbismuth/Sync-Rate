/**
 * Sync Rate plugin SDK — drop-in plugins add views and Sync Up phases without
 * forking the app. Sidecar loads plugin.ts; dashboard mounts dashboard.tsx.
 */
import type { KnowledgeGraph, GraphNode } from "@sync-rate/schema/types";

export type PluginGraphKind =
  | "knowledge"
  | "domain"
  | "architecture"
  | "feature-trace"
  | "ui"
  | "dataflow"
  | (string & {});

/** Context the sidecar passes into plugin contributions and Sync Up helpers. */
export interface PluginContext {
  projectPath: string;
  projectId?: string;
  projectName?: string;
  graphs: Partial<Record<string, KnowledgeGraph | Record<string, unknown>>>;
  queryNodes?: (kind: string, nodeType?: string) => Promise<unknown[]>;
  queryEdges?: (kind: string) => Promise<unknown[]>;
  /** Read a project-relative source file (host enforces path + size limits). */
  readFile?: (relPath: string) => Promise<{ file: string; text: string }>;
}

/** Inputs for a plugin agent Sync Up phase prompt. */
export interface PluginAgentPromptContext {
  digestPath: string;
  codeMapPath: string;
  outPath: string;
  projectName: string;
  projectPath: string;
}

export interface PluginAgentNormalizeResult {
  doc: Record<string, unknown>;
  message: string;
}

/**
 * Sync Up phase owned entirely by the plugin (no core hard-coding).
 * Manifest syncPhase supplies id/label/hint/mode; handlers live on the plugin entry.
 */
export interface PluginSyncPhaseHandlers {
  mode: "skeleton" | "agent";
  /** Starter JSON when mode is skeleton (or fallback seed). */
  buildSkeleton?: (projectName: string) => Record<string, unknown>;
  /** Agent prompt when mode is agent. */
  buildAgentPrompt?: (ctx: PluginAgentPromptContext) => string;
  /** Validate/normalize agent JSON output when mode is agent. */
  normalizeAgentDoc?: (raw: unknown, projectName: string) => PluginAgentNormalizeResult;
}

export interface LayoutContribution {
  id: string;
  label: string;
  description?: string;
  appliesTo: PluginGraphKind[];
  layout: (ctx: PluginContext, graph: KnowledgeGraph) => Promise<Record<string, { x: number; y: number }>> | Record<string, { x: number; y: number }>;
}

export interface ViewContribution {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  primary?: boolean;
  mount: string;
}

export interface NodeTypeContribution {
  type: string;
  label: string;
  colorVar?: string;
  summarize?: (node: GraphNode, ctx: PluginContext) => string;
}

export interface SyncRatePlugin {
  id: string;
  name: string;
  version: string;
  contributeLayouts?(ctx: PluginContext): LayoutContribution[] | Promise<LayoutContribution[]>;
  contributeViews?(ctx: PluginContext): ViewContribution[] | Promise<ViewContribution[]>;
  contributeNodes?(ctx: PluginContext): NodeTypeContribution[] | Promise<NodeTypeContribution[]>;
  onGraphUpdated?(ctx: PluginContext): void | Promise<void>;
  /**
   * Handlers for the Sync Up phase declared in plugin.json.
   * Required when syncPhase.mode is "agent"; buildSkeleton recommended for "skeleton".
   */
  syncPhaseHandlers?: PluginSyncPhaseHandlers;
}

/** On-disk manifest in plugins/<id>/plugin.json */
export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  entry: string;
  dashboard?: string;
  mount: string;
  viewId: string;
  graphKind?: string;
  dataFile?: string;
  syncPhase?: { id: string; label: string; hint?: string; mode?: "skeleton" | "agent" };
}

export type PluginHealthStatus = "ok" | "broken";

export interface PluginSyncPhaseInfo {
  id: string;
  label: string;
  hint?: string;
  mode?: "skeleton" | "agent";
}

export interface PluginHealthInfo {
  id: string;
  name: string;
  version: string;
  status: PluginHealthStatus;
  enabled?: boolean;
  error?: string;
  mount?: string;
  viewId?: string;
  graphKind?: string;
  dataFile?: string;
  folder?: string;
  syncPhase?: PluginSyncPhaseInfo;
}

/** Catalog row for Sync Up + job runner (includes handlers from the plugin entry). */
export interface PluginSyncPhaseSpec extends PluginSyncPhaseInfo {
  pluginId: string;
  dataFile: string;
  graphKind: string;
  mode?: "skeleton" | "agent";
  handlers?: PluginSyncPhaseHandlers;
}

/**
 * Injected into dashboard plugin components by the host wrapper.
 * Plugins should use only this object — never Sync Rate internals.
 */
export interface PluginHost {
  doc: unknown;
  onSave: (doc: unknown) => Promise<void>;
  projectPath: string;
  projectId: string;
  getGraph: (kind: string) => Promise<unknown | null>;
  queryNodes: (kind: string, nodeType?: string) => Promise<unknown[]>;
  queryEdges: (kind: string) => Promise<unknown[]>;
  readFile: (relPath: string) => Promise<{ file: string; text: string }>;
}

export interface PluginRegistrySnapshot {
  plugins: PluginHealthInfo[];
  layouts: LayoutContribution[];
  views: ViewContribution[];
  nodes: NodeTypeContribution[];
  syncPhases: PluginSyncPhaseSpec[];
}

/** In-process plugin registry used by the sidecar. */
export class PluginRegistry {
  private plugins = new Map<string, SyncRatePlugin>();
  private health = new Map<string, PluginHealthInfo>();

  register(plugin: SyncRatePlugin, meta?: Partial<PluginHealthInfo>): void {
    if (this.plugins.has(plugin.id) || this.health.has(plugin.id)) {
      throw new Error(`Plugin already registered: ${plugin.id}`);
    }
    this.plugins.set(plugin.id, plugin);
    this.health.set(plugin.id, {
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      status: "ok",
      ...meta,
    });
  }

  markBroken(info: PluginHealthInfo): void {
    this.health.set(info.id, { ...info, status: "broken" });
  }

  unregister(id: string): boolean {
    this.health.delete(id);
    return this.plugins.delete(id);
  }

  get(id: string): SyncRatePlugin | undefined {
    return this.plugins.get(id);
  }

  list(): SyncRatePlugin[] {
    return [...this.plugins.values()];
  }

  listHealth(): PluginHealthInfo[] {
    return [...this.health.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  applyEnabledFlags(disabledIds: Iterable<string>): void {
    const disabled = new Set(disabledIds);
    for (const [id, info] of this.health) {
      this.health.set(id, { ...info, enabled: !disabled.has(id) });
    }
  }

  dataFileMappings(): Array<{ file: string; kind: string }> {
    const out: Array<{ file: string; kind: string }> = [];
    for (const h of this.health.values()) {
      if (h.status !== "ok" || h.enabled === false || !h.dataFile || !h.graphKind) continue;
      out.push({ file: h.dataFile, kind: h.graphKind });
    }
    return out;
  }

  syncPhaseCatalog(): PluginSyncPhaseSpec[] {
    const out: PluginSyncPhaseSpec[] = [];
    for (const h of this.health.values()) {
      if (h.status !== "ok" || h.enabled === false || !h.syncPhase || !h.dataFile || !h.graphKind) continue;
      const plugin = this.plugins.get(h.id);
      const handlers = plugin?.syncPhaseHandlers;
      const mode = h.syncPhase.mode ?? handlers?.mode ?? "skeleton";
      out.push({
        pluginId: h.id,
        id: h.syncPhase.id,
        label: h.syncPhase.label,
        hint: h.syncPhase.hint,
        mode,
        dataFile: h.dataFile,
        graphKind: h.graphKind,
        handlers,
      });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }

  /** JSON-safe catalog for HTTP (no function handlers). */
  syncPhaseCatalogPublic(): Array<Omit<PluginSyncPhaseSpec, "handlers">> {
    return this.syncPhaseCatalog().map(({ handlers: _handlers, ...rest }) => rest);
  }

  async snapshot(ctx: PluginContext): Promise<PluginRegistrySnapshot> {
    const layouts: LayoutContribution[] = [];
    const views: ViewContribution[] = [];
    const nodes: NodeTypeContribution[] = [];
    const disabled = new Set(
      [...this.health.values()].filter((h) => h.enabled === false).map((h) => h.id),
    );
    for (const plugin of this.plugins.values()) {
      if (disabled.has(plugin.id)) continue;
      // Layouts/nodes stay in-process only — they may carry functions and are not sent over HTTP.
      if (plugin.contributeLayouts) layouts.push(...(await plugin.contributeLayouts(ctx)));
      if (plugin.contributeViews) views.push(...(await plugin.contributeViews(ctx)));
      if (plugin.contributeNodes) nodes.push(...(await plugin.contributeNodes(ctx)));
    }
    return {
      plugins: this.listHealth(),
      layouts: [],
      views,
      nodes: [],
      syncPhases: this.syncPhaseCatalogPublic(),
    };
  }
}

export function createPluginRegistry(): PluginRegistry {
  return new PluginRegistry();
}

/** Shared agent rules appended by plugins that run Sync Up agent phases. */
export function pluginAgentSharedRules(outPath: string): string {
  return `
Rules:
- You are running non-interactively inside Sync Rate. Do not ask questions or wait for confirmation. Make reasonable choices and finish.
- Do not modify any project source files. The only file you may write is: ${outPath}
- Write strict JSON only (no comments, no markdown fences) to that file, then reply with one short sentence.
- Prefer evidence from the Code Map digest and real source files. Do not invent facts that are not present.`;
}
