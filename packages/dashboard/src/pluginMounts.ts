/**
 * Discover drop-in plugin dashboard modules under the repo plugins folder
 * and wrap them with the stable PluginHost contract.
 */
import { createElement, type ComponentType } from "react";
import type { PluginHost } from "@sync-rate/plugin-sdk";
import SrUiView from "./components/SrUiView";
import { fetchGraph, fetchSource, queryGraphEdges, queryGraphNodes } from "./lib/syncRateApi";
import { savePluginDoc, useSyncRateStore, type ViewMode } from "./syncRateStore";

export interface DropInDashboardModule {
  mount: string;
  viewId: string;
  label: string;
  graphKind: string;
  Component: ComponentType<{ host: PluginHost }>;
  readDoc: (raw: unknown) => unknown;
}

function isDashboardModule(value: unknown): value is DropInDashboardModule {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.mount === "string" &&
    typeof m.viewId === "string" &&
    typeof m.label === "string" &&
    typeof m.graphKind === "string" &&
    typeof m.Component === "function" &&
    typeof m.readDoc === "function"
  );
}

function wrapPluginView(mod: DropInDashboardModule): ComponentType {
  const View = mod.Component;
  const kind = mod.graphKind;
  const readDoc = mod.readDoc;
  function WrappedPluginView() {
    const raw = useSyncRateStore((s) => s.pluginDocs[kind] ?? null);
    const session = useSyncRateStore((s) => s.session);
    const doc = readDoc(raw);
    const projectPath = session?.projectPath ?? "";
    const projectId = session?.projectId ?? "";

    const host: PluginHost = {
      doc,
      projectPath,
      projectId,
      onSave: async (next: unknown) => {
        await savePluginDoc(kind, next);
      },
      getGraph: async (graphKind: string) => {
        if (!projectId) return null;
        try {
          return await fetchGraph(projectId, graphKind);
        } catch {
          return null;
        }
      },
      queryNodes: async (graphKind: string, nodeType?: string) => {
        if (!projectId) return [];
        try {
          return await queryGraphNodes(projectId, graphKind, nodeType);
        } catch {
          return [];
        }
      },
      queryEdges: async (graphKind: string) => {
        if (!projectId) return [];
        try {
          return await queryGraphEdges(projectId, graphKind);
        } catch {
          return [];
        }
      },
      readFile: async (relPath: string) => {
        if (!projectPath) throw new Error("No project open");
        return fetchSource(projectPath, relPath);
      },
    };

    return createElement(View, { host });
  }
  WrappedPluginView.displayName = `Plugin(${mod.mount})`;
  return WrappedPluginView;
}

const discovered = import.meta.glob("../../../plugins/*/src/dashboard.tsx", { eager: true });

const dropInMounts: Record<string, { view: ViewMode; component: ComponentType; label: string; graphKind: string }> = {};

for (const [pathKey, mod] of Object.entries(discovered)) {
  const exported = (mod as { default?: unknown }).default ?? mod;
  if (!isDashboardModule(exported)) {
    console.warn(`[sync-rate] skip plugin dashboard (bad export): ${pathKey}`);
    continue;
  }
  dropInMounts[exported.mount] = {
    view: exported.viewId,
    component: wrapPluginView(exported),
    label: exported.label,
    graphKind: exported.graphKind,
  };
}

/** Dashboard components that plugin views can mount into, by mount id. */
export const PLUGIN_MOUNTS: Record<string, { view: ViewMode; component: ComponentType; label?: string }> = {
  "ui-canvas": { view: "ui", component: SrUiView, label: "UI" },
  ...Object.fromEntries(
    Object.entries(dropInMounts).map(([mount, m]) => [mount, { view: m.view, component: m.component, label: m.label }]),
  ),
};

/** Graph kinds drop-in plugins expect to load into pluginDocs. */
export function pluginGraphKinds(): string[] {
  return [...new Set(Object.values(dropInMounts).map((m) => m.graphKind))];
}

/**
 * Local fallback nav entries from discovered dashboard modules + built-in UI.
 * Used when /api/plugins has not populated pluginViews yet (so tabs still appear).
 */
export function localPluginNav(): Array<{ id: ViewMode; label: string; mount: string }> {
  const out: Array<{ id: ViewMode; label: string; mount: string }> = [
    { id: "ui", label: "UI", mount: "ui-canvas" },
  ];
  for (const [mount, m] of Object.entries(dropInMounts)) {
    out.push({ id: m.view, label: m.label, mount });
  }
  return out;
}
