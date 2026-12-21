import { create } from "zustand";
import { SearchEngine } from "@sync-rate/schema/graphSearch";
import type { SearchResult } from "@sync-rate/schema/graphSearch";
import { validateGraph } from "@sync-rate/schema/graphSchema";
import type { GraphIssue } from "@sync-rate/schema/graphSchema";
import type { GraphNode, KnowledgeGraph, TourStep } from "@sync-rate/schema/types";
import { validateDataFlowGraph } from "@sync-rate/schema/dataflow";
import type { DataFlowGraph } from "@sync-rate/schema/dataflow";
import {
  readArchitecture,
  readFeatureTrace,
  readUiCanvas,
  type ArchitectureDoc,
  type FeatureTraceDoc,
  type UiCanvasDoc,
} from "@sync-rate/schema/maps";
import { emptyChanges, type ChangeView, type ChangesDoc } from "@sync-rate/schema/changes";
import {
  readAudioSettings,
  writeAudioSettings,
  type AgentAudioSettings,
} from "./lib/srAgentAudio";
import { MAP_LAYOUTS, type MapLayout } from "./lib/srCodeTree";
import {
  addMapItem,
  editMapItem,
  removeMapItem,
  fetchChanges,
  fetchGraph,
  fetchPlugins,
  fetchTour,
  putGraphDoc,
  resolveMapChanges,
  type BuildTaskInfo,
  type PluginViewInfo,
  type ResolveAction,
  type SyncJobInfo,
} from "./lib/syncRateApi";

export type CoreViewMode =
  | "code-map"
  | "flows"
  | "architecture"
  | "feature-trace"
  | "ui"
  | "sync"
  | "agent"
  | "settings";

/** Core tabs plus drop-in plugin view ids (notes, api, security, …). */
export type ViewMode = CoreViewMode | (string & {});

/** Snapshot of the side pane so Back can restore view + selection. */
export interface PaneReturnFrame {
  label: string;
  view: ViewMode;
  sidePaneTab: "details" | "agent";
  paneSummary: boolean;
  selectedNodeId: string | null;
  archSelectedId: string | null;
  uiSelected: { pageId: string; elementId?: string } | null;
  selectedTraceItemId: string | null;
  traceFeatureId: string | null;
}

export interface LineageTarget {
  /** Trace this variable, or the inputs/outputs of this function. */
  varId?: string;
  functionId?: string;
  nonce: number;
}

export interface AskChatState {
  lines: Array<{ role: "user" | "assistant"; text: string }>;
  draft: string;
  turnId: string | null;
  error: string | null;
}

export interface Walkthrough {
  ids: string[];
  index: number;
}

const LAYOUT_KEY = "sync-rate.map-layout";
type LayoutTree = "code-map" | "flows" | "lineage";

function readLayouts(): Record<LayoutTree, MapLayout> {
  const fallback: Record<LayoutTree, MapLayout> = { "code-map": "left-right", flows: "left-right", lineage: "left-right" };
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") as Partial<Record<LayoutTree, string>>;
    for (const tree of ["code-map", "flows", "lineage"] as const) {
      const value = saved[tree] === "radial" ? "dendrogram" : saved[tree];
      if (value && (MAP_LAYOUTS as readonly string[]).includes(value)) fallback[tree] = value as MapLayout;
    }
  } catch {
    /* storage unavailable */
  }
  return fallback;
}

export interface TourPlay {
  steps: TourStep[];
  index: number;
  source: "agent" | "built-in";
}

export interface SyncRateSession {
  projectPath: string;
  projectId: string;
  dataDir: string;
}

interface SyncRateState {
  session: SyncRateSession | null;
  view: ViewMode;
  graph: KnowledgeGraph | null;
  domainGraph: KnowledgeGraph | null;
  featureTrace: FeatureTraceDoc | null;
  architecture: ArchitectureDoc | null;
  dataFlow: DataFlowGraph | null;
  mapFocus: { id: string; nonce: number } | null;
  mapFilter: { label: string; nodeIds: string[] } | null;
  /** The feature the selected item belongs to (what the side pane shows). */
  traceFeatureId: string | null;
  /** Exact selected feature, touchpoint or step. */
  selectedTraceItemId: string | null;
  /** True while the Focus view is open (traceFocusIds is set). */
  traceStepsOpen: boolean;
  /** Feature ids whose touchpoint rows are open on the cards. */
  expandedFeatures: string[];
  /** Ticked features and touchpoints (checkbox multi-select). */
  traceSelection: string[];
  /** Ids shown in the Focus view, or null for the card grid. */
  traceFocusIds: string[] | null;
  /** Ids the Ask dialog is building context for, or null when it is closed. */
  traceAskIds: string[] | null;
  askSeed: { text: string; nonce: number } | null;
  /** Prefills Build mode (for example after Create new project). */
  buildSeed: { text: string; nonce: number; guide?: string } | null;
  /** Ask chat stays in the store so switching tabs does not wipe the conversation. */
  askChat: AskChatState;
  /** After Propose finishes, accept every change and start Build code. */
  buildAfterPropose: boolean;
  graphIssues: GraphIssue[];
  selectedNodeId: string | null;
  searchQuery: string;
  searchResults: SearchResult[];
  status: string | null;
  error: string | null;
  search: SearchEngine | null;
  syncJob: SyncJobInfo | null;
  layoutUnlocked: boolean;
  codePreview: { file: string; line: number; nonce: number } | null;
  lineage: LineageTarget | null;
  /** Expanded group ids on the Code Map and Flows trees. */
  codeMapExpanded: string[];
  flowsExpanded: string[];
  /** Focus request for any map (walkthrough, zoom buttons). */
  viewFocus: { view: ChangeView; id: string; nonce: number } | null;
  archSelectedId: string | null;
  changes: ChangesDoc;
  agentMode: "ask" | "build";
  /** Classic / Kokoro TTS + mic controls for the Agent pane. */
  agentAudio: AgentAudioSettings;
  /** True while TTS is synthesizing or playing. Mic stays muted when mic mode is on. */
  agentSpeaking: boolean;
  /** Live speech-recognition draft shown while the user talks. */
  voiceHearing: string | null;
  walkthrough: Walkthrough | null;
  pluginViews: PluginViewInfo[];
  /** Drop-in plugin documents keyed by graphKind (notes, api-surface, …). */
  pluginDocs: Record<string, unknown>;
  buildTask: BuildTaskInfo | null;
  uiCanvas: UiCanvasDoc | null;
  uiOpenPages: string[];
  uiSelected: { pageId: string; elementId?: string } | null;
  /** Tour written by the agent (Regenerate Guided Tour); empty means use the built-in one. */
  agentTour: TourStep[];
  tourPlay: TourPlay | null;
  /** Right pane shows the Project Summary until a node is clicked. */
  paneSummary: boolean;
  /** Details vs Agent tab in the map side pane. Ask navigation keeps Agent. */
  sidePaneTab: "details" | "agent";
  /** Stack of pane places to return to after a side-pane navigation. */
  paneReturnStack: PaneReturnFrame[];
  /** Node layout style per map, remembered between visits. */
  mapLayout: Record<LayoutTree, MapLayout>;
  /** Node the circular and alluvial layouts are drawn around, per map. */
  layoutFocus: Record<LayoutTree, string | null>;

  setMapLayout: (tree: LayoutTree, layout: MapLayout) => void;
  setLayoutFocus: (tree: LayoutTree, id: string) => void;
  setAgentTour: (steps: TourStep[]) => void;
  startTour: (steps: TourStep[], source: TourPlay["source"]) => void;
  tourGo: (index: number) => void;
  endTour: () => void;
  showSummary: (show: boolean) => void;
  setSidePaneTab: (tab: "details" | "agent") => void;
  setView: (view: ViewMode) => void;
  /** Label for the current side-pane place (Details, Agent, UI, …). */
  paneOriginLabel: () => string;
  /** Remember where the side pane was, then run a navigation away from it. */
  leavePaneTo: (run: () => void, label?: string) => void;
  returnToPane: () => void;
  clearPaneReturn: () => void;
  openLineage: (target: Omit<LineageTarget, "nonce">) => void;
  closeLineage: () => void;
  toggleExpanded: (tree: "code-map" | "flows", id: string) => void;
  setExpanded: (tree: "code-map" | "flows", ids: string[]) => void;
  focusItem: (view: ChangeView, id: string) => void;
  selectArch: (id: string | null) => void;
  setChanges: (doc: ChangesDoc) => void;
  setAgentMode: (mode: "ask" | "build") => void;
  setAgentAudio: (patch: Partial<AgentAudioSettings>) => void;
  setAgentSpeaking: (speaking: boolean) => void;
  setVoiceHearing: (text: string | null) => void;
  setWalkthrough: (walk: Walkthrough | null) => void;
  setPluginViews: (views: PluginViewInfo[]) => void;
  setPluginDocs: (docs: Record<string, unknown>) => void;
  setBuildTask: (task: BuildTaskInfo | null) => void;
  setBuildAfterPropose: (next: boolean) => void;
  setAskChat: (patch: Partial<AskChatState>) => void;
  setUiCanvas: (doc: UiCanvasDoc | null) => void;
  openUiPage: (pageId: string) => void;
  closeUiPage: (pageId: string) => void;
  selectUi: (sel: { pageId: string; elementId?: string } | null) => void;
  setLayoutUnlocked: (unlocked: boolean) => void;
  openCodePreview: (file: string, line?: number) => void;
  closeCodePreview: () => void;
  setSyncJob: (job: SyncJobInfo | null) => void;
  setSession: (session: SyncRateSession | null) => void;
  setGraph: (graph: KnowledgeGraph | null, issues?: GraphIssue[]) => void;
  setDomainGraph: (graph: KnowledgeGraph | null) => void;
  setFeatureTrace: (doc: FeatureTraceDoc | null) => void;
  setArchitecture: (doc: ArchitectureDoc | null) => void;
  setDataFlow: (graph: DataFlowGraph | null) => void;
  focusOnMap: (id: string) => void;
  openFeatureCards: () => void;
  selectTraceFeature: (id: string | null) => void;
  selectTraceItem: (id: string | null) => void;
  toggleFeatureExpanded: (id: string) => void;
  setExpandedFeatures: (ids: string[]) => void;
  toggleTraceSelection: (id: string) => void;
  clearTraceSelection: () => void;
  focusTrace: (ids: string[] | null) => void;
  openTraceAsk: (ids: string[] | null) => void;
  openTraceSteps: () => void;
  focusFeatureOnMap: (label: string, nodeIds: string[]) => void;
  /** Show an ask-mode graph query on the Code Map (live or from a query chip). */
  applyAskQuery: (label: string, nodeIds: string[]) => void;
  clearMapFilter: () => void;
  seedAsk: (text: string) => void;
  /** Open Agent → Build with a draft request (and optional guide blurb). */
  seedBuild: (text: string, guide?: string) => void;
  selectNode: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  setStatus: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  selectedNode: () => GraphNode | null;
}

export const useSyncRateStore = create<SyncRateState>((set, get) => ({
  session: null,
  view: "feature-trace",
  graph: null,
  domainGraph: null,
  featureTrace: null,
  architecture: null,
  dataFlow: null,
  mapFocus: null,
  mapFilter: null,
  traceFeatureId: null,
  selectedTraceItemId: null,
  traceStepsOpen: false,
  expandedFeatures: [],
  traceSelection: [],
  traceFocusIds: null,
  traceAskIds: null,
  askSeed: null,
  buildSeed: null,
  askChat: { lines: [], draft: "", turnId: null, error: null },
  buildAfterPropose: false,
  graphIssues: [],
  selectedNodeId: null,
  searchQuery: "",
  searchResults: [],
  status: null,
  error: null,
  search: null,
  syncJob: null,
  layoutUnlocked: false,
  codePreview: null,
  lineage: null,
  codeMapExpanded: [],
  flowsExpanded: [],
  viewFocus: null,
  archSelectedId: null,
  changes: emptyChanges(),
  agentMode: "ask",
  agentAudio: readAudioSettings(),
  agentSpeaking: false,
  voiceHearing: null,
  walkthrough: null,
  pluginViews: [],
  pluginDocs: {},
  buildTask: null,
  uiCanvas: null,
  uiOpenPages: [],
  uiSelected: null,
  agentTour: [],
  tourPlay: null,
  paneSummary: false,
  sidePaneTab: "details",
  paneReturnStack: [],
  mapLayout: readLayouts(),
  layoutFocus: { "code-map": null, flows: null, lineage: null },

  setSidePaneTab: (sidePaneTab) => set({ sidePaneTab }),
  setView: (view) =>
    set((s) => ({
      view,
      // Leaving the Code Map clears a live ask/feature query so the next visit starts fresh.
      ...(s.view === "code-map" && view !== "code-map" ? { mapFilter: null } : {}),
      // Opening Agent from the top nav prefers the Agent side tab when you return to a map.
      ...(view === "agent" ? { sidePaneTab: "agent" as const } : {}),
    })),
  paneOriginLabel: () => {
    const s = get();
    if (s.sidePaneTab === "agent") return "Agent";
    if (s.paneSummary) return "Summary";
    if (s.view === "ui") return "UI";
    if (s.view === "feature-trace") return "Feature Trace";
    if (s.view === "architecture") return "Architecture";
    if (s.view === "flows") return "Flows";
    if (s.view === "code-map") return "Code Map";
    return "Details";
  },
  leavePaneTo: (run, label) => {
    const s = get();
    const frame: PaneReturnFrame = {
      label: label ?? s.paneOriginLabel(),
      view: s.view,
      sidePaneTab: s.sidePaneTab,
      paneSummary: s.paneSummary,
      selectedNodeId: s.selectedNodeId,
      archSelectedId: s.archSelectedId,
      uiSelected: s.uiSelected,
      selectedTraceItemId: s.selectedTraceItemId,
      traceFeatureId: s.traceFeatureId,
    };
    set({ paneReturnStack: [...s.paneReturnStack, frame].slice(-8) });
    run();
  },
  returnToPane: () => {
    const stack = get().paneReturnStack;
    if (!stack.length) return;
    const frame = stack[stack.length - 1];
    set({
      paneReturnStack: stack.slice(0, -1),
      view: frame.view,
      sidePaneTab: frame.sidePaneTab,
      paneSummary: frame.paneSummary,
      selectedNodeId: frame.selectedNodeId,
      archSelectedId: frame.archSelectedId,
      uiSelected: frame.uiSelected,
      selectedTraceItemId: frame.selectedTraceItemId,
      traceFeatureId: frame.traceFeatureId,
      codePreview: null,
      lineage: null,
    });
  },
  clearPaneReturn: () => set({ paneReturnStack: [] }),
  openLineage: (target) => set({ lineage: { ...target, nonce: Date.now() } }),
  closeLineage: () => set({ lineage: null }),
  toggleExpanded: (tree, id) => {
    const key = tree === "code-map" ? "codeMapExpanded" : "flowsExpanded";
    const list = get()[key];
    set({ [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } as Partial<SyncRateState>);
  },
  setExpanded: (tree, ids) => set({ [tree === "code-map" ? "codeMapExpanded" : "flowsExpanded"]: ids } as Partial<SyncRateState>),
  focusItem: (view, id) => {
    const viewFocus = { view, id, nonce: Date.now() };
    if (view === "code-map") return set({ view, viewFocus, selectedNodeId: id, mapFocus: { id, nonce: viewFocus.nonce }, mapFilter: null, lineage: null });
    const leaveMap = get().view === "code-map" ? { mapFilter: null as null } : {};
    if (view === "flows") return set({ view, viewFocus, selectedNodeId: id, ...leaveMap });
    if (view === "architecture") return set({ view, viewFocus, archSelectedId: id, ...leaveMap });
    if (view === "feature-trace") {
      set({ view, viewFocus, traceStepsOpen: false, traceFocusIds: null, ...leaveMap });
      get().selectTraceItem(id);
      const feature = get().traceFeatureId;
      if (feature && !get().expandedFeatures.includes(feature)) set({ expandedFeatures: [...get().expandedFeatures, feature] });
      return;
    }
    const doc = get().uiCanvas;
    const page = doc?.pages.find((p) => p.id === id || p.elements.some((e) => e.id === id));
    const pageId = page?.id ?? id;
    set({
      view: "ui",
      viewFocus,
      ...leaveMap,
      uiOpenPages: [pageId],
      uiSelected: { pageId, ...(page && page.id !== id ? { elementId: id } : {}) },
    });
  },
  selectArch: (archSelectedId) => set({ archSelectedId }),
  setChanges: (changes) => set({ changes }),
  setAgentMode: (agentMode) => set({ agentMode }),
  setAgentAudio: (patch) =>
    set((s) => {
      const agentAudio = { ...s.agentAudio, ...patch };
      writeAudioSettings(agentAudio);
      return { agentAudio };
    }),
  setAgentSpeaking: (agentSpeaking) => set({ agentSpeaking }),
  setVoiceHearing: (voiceHearing) => set({ voiceHearing }),
  setWalkthrough: (walkthrough) => set({ walkthrough }),
  setPluginViews: (pluginViews) => set({ pluginViews }),
  setPluginDocs: (pluginDocs) => set({ pluginDocs }),
  setBuildTask: (buildTask) => set({ buildTask }),
  setBuildAfterPropose: (buildAfterPropose) => set({ buildAfterPropose }),
  setAskChat: (patch) => set((s) => ({ askChat: { ...s.askChat, ...patch } })),
  setUiCanvas: (uiCanvas) => set({ uiCanvas }),
  openUiPage: (pageId) => set({ uiOpenPages: [pageId], uiSelected: { pageId } }),
  closeUiPage: (pageId) =>
    set((s) => ({
      uiOpenPages: s.uiOpenPages.filter((p) => p !== pageId),
      uiSelected: s.uiSelected?.pageId === pageId ? null : s.uiSelected,
    })),
  selectUi: (uiSelected) =>
    set({
      uiSelected,
      ...(uiSelected?.pageId ? { uiOpenPages: [uiSelected.pageId] } : {}),
    }),
  setLayoutUnlocked: (layoutUnlocked) => set({ layoutUnlocked }),
  openCodePreview: (file, line = 1) => set({ codePreview: { file, line, nonce: Date.now() } }),
  closeCodePreview: () => set({ codePreview: null }),
  setSyncJob: (syncJob) => set({ syncJob }),
  setSession: (session) =>
    set(
      session
        ? { session }
        : {
            session,
            tourPlay: null,
            agentTour: [],
            paneSummary: false,
            paneReturnStack: [],
            askChat: { lines: [], draft: "", turnId: null, error: null },
            buildAfterPropose: false,
            codePreview: null,
            lineage: null,
          },
    ),
  setAgentTour: (agentTour) => set({ agentTour }),
  startTour: (steps, source) => set(steps.length ? { tourPlay: { steps, index: 0, source } } : { tourPlay: null }),
  tourGo: (index) =>
    set((s) => (s.tourPlay ? { tourPlay: { ...s.tourPlay, index: Math.max(0, Math.min(index, s.tourPlay.steps.length - 1)) } } : {})),
  endTour: () => set({ tourPlay: null }),
  showSummary: (paneSummary) => set({ paneSummary, ...(paneSummary ? { sidePaneTab: "details" as const } : {}) }),
  setMapLayout: (tree, layout) =>
    set((s) => {
      const mapLayout = { ...s.mapLayout, [tree]: layout };
      try {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(mapLayout));
      } catch {
        /* storage unavailable */
      }
      return { mapLayout };
    }),
  setLayoutFocus: (tree, id) =>
    set((s) => {
      const next = s.layoutFocus[tree] === id ? null : id;
      const layoutFocus = { ...s.layoutFocus, [tree]: next };
      if (!next || tree === "lineage") return { layoutFocus };
      if (tree === "code-map") return { layoutFocus, selectedNodeId: id, mapFocus: { id, nonce: Date.now() }, mapFilter: null };
      return { layoutFocus, selectedNodeId: id, viewFocus: { view: "flows", id, nonce: Date.now() } };
    }),
  setGraph: (graph, issues = []) => {
    const { selectedNodeId, domainGraph } = get();
    const keep = selectedNodeId && (graph?.nodes.some((n) => n.id === selectedNodeId) || domainGraph?.nodes.some((n) => n.id === selectedNodeId));
    set({
      graph,
      graphIssues: issues,
      search: graph ? new SearchEngine(graph.nodes) : null,
      searchResults: [],
      selectedNodeId: keep ? selectedNodeId : null,
    });
  },
  setDomainGraph: (domainGraph) => set({ domainGraph }),
  setFeatureTrace: (featureTrace) => set({ featureTrace }),
  setArchitecture: (architecture) => set({ architecture }),
  setDataFlow: (dataFlow) => set({ dataFlow }),
  focusOnMap: (id) => set({ selectedNodeId: id, view: "code-map", mapFocus: { id, nonce: Date.now() }, mapFilter: null, lineage: null }),
  openFeatureCards: () =>
    set((s) => ({
      view: "feature-trace",
      traceStepsOpen: false,
      traceFocusIds: null,
      traceFeatureId: null,
      selectedTraceItemId: null,
      ...(s.view === "code-map" ? { mapFilter: null } : {}),
    })),
  selectTraceFeature: (traceFeatureId) =>
    set({ traceFeatureId, selectedTraceItemId: traceFeatureId, traceStepsOpen: false, traceFocusIds: null }),
  selectTraceItem: (id) => {
    const doc = get().featureTrace;
    const touch = id ? doc?.touchpoints.find((t) => t.id === id) : undefined;
    const step = id && !touch ? doc?.steps.find((x) => x.id === id) : undefined;
    const owner = touch?.featureId
      ?? (step && doc ? doc.touchpoints.find((t) => doc.links.some((l) => l.touchpointId === t.id && l.target === step.id))?.featureId : undefined)
      ?? id;
    set({ selectedTraceItemId: id, traceFeatureId: id ? owner ?? null : null });
  },
  toggleFeatureExpanded: (id) =>
    set((s) => ({ expandedFeatures: s.expandedFeatures.includes(id) ? s.expandedFeatures.filter((x) => x !== id) : [...s.expandedFeatures, id] })),
  setExpandedFeatures: (expandedFeatures) => set({ expandedFeatures }),
  toggleTraceSelection: (id) =>
    set((s) => ({ traceSelection: s.traceSelection.includes(id) ? s.traceSelection.filter((x) => x !== id) : [...s.traceSelection, id] })),
  clearTraceSelection: () => set({ traceSelection: [] }),
  focusTrace: (ids) =>
    set(ids && ids.length ? { traceFocusIds: ids, traceStepsOpen: true, view: "feature-trace" } : { traceFocusIds: null, traceStepsOpen: false }),
  openTraceAsk: (traceAskIds) => set({ traceAskIds: traceAskIds && traceAskIds.length ? traceAskIds : null }),
  openTraceSteps: () => {
    const id = get().selectedTraceItemId ?? get().traceFeatureId;
    set(id ? { traceFocusIds: [id], traceStepsOpen: true, view: "feature-trace" } : { traceStepsOpen: false });
  },
  focusFeatureOnMap: (label, nodeIds) =>
    set({
      view: "code-map",
      mapFilter: { label, nodeIds },
      selectedNodeId: null,
      mapFocus: null,
      lineage: null,
    }),
  applyAskQuery: (label, nodeIds) => {
    const ids = [...new Set(nodeIds.map((id) => id.trim()).filter(Boolean))];
    if (!ids.length) return;
    set({
      view: "code-map",
      mapFilter: { label: label.trim() || "Ask query", nodeIds: ids },
      selectedNodeId: ids[0] ?? null,
      mapFocus: ids[0] ? { id: ids[0], nonce: Date.now() } : null,
      lineage: null,
      paneSummary: false,
      // Keep chatting while the map follows the agent.
      sidePaneTab: "agent",
    });
  },
  clearMapFilter: () => set({ mapFilter: null }),
  seedAsk: (text) => set((s) => ({
    askSeed: { text, nonce: Date.now() },
    view: "agent",
    agentMode: "ask",
    sidePaneTab: "agent",
    ...(s.view === "code-map" ? { mapFilter: null } : {}),
  })),
  seedBuild: (text, guide) => set({
    buildSeed: { text, nonce: Date.now(), guide },
    view: "agent",
    agentMode: "build",
    sidePaneTab: "agent",
  }),
  selectNode: (selectedNodeId) => set({ selectedNodeId }),
  setSearchQuery: (searchQuery) => {
    const engine = get().search;
    const searchResults = engine && searchQuery.trim() ? engine.search(searchQuery, { limit: 40 }) : [];
    set({ searchQuery, searchResults });
  },
  setStatus: (status) => set({ status }),
  setError: (error) => set({ error }),
  selectedNode: () => {
    const { graph, domainGraph, selectedNodeId, view } = get();
    if (!selectedNodeId) return null;
    const order = view === "flows" ? [domainGraph, graph] : [graph, domainGraph];
    for (const g of order) {
      const hit = g?.nodes.find((n) => n.id === selectedNodeId);
      if (hit) return hit;
    }
    return null;
  },
}));

export async function refreshTour(projectPath?: string): Promise<void> {
  const path = projectPath ?? useSyncRateStore.getState().session?.projectPath;
  if (!path) return;
  try {
    useSyncRateStore.getState().setAgentTour((await fetchTour(path)).steps);
  } catch {
    useSyncRateStore.getState().setAgentTour([]);
  }
}

export async function refreshChanges(projectPath?: string): Promise<void> {
  const path = projectPath ?? useSyncRateStore.getState().session?.projectPath;
  if (!path) return;
  try {
    useSyncRateStore.getState().setChanges(await fetchChanges(path));
  } catch {
    /* sidecar without change tracking */
  }
}

export async function refreshPlugins(): Promise<void> {
  const apply = (snap: Awaited<ReturnType<typeof fetchPlugins>>) => {
    // Snapshot already omits disabled plugins from views.
    useSyncRateStore.getState().setPluginViews(snap.views.filter((v) => v && typeof v.id === "string"));
  };
  try {
    apply(await fetchPlugins());
  } catch {
    // Retry once — first call can race token/proxy right after auth.
    try {
      apply(await fetchPlugins());
    } catch {
      /* plugins are optional; local mount fallback still shows tabs */
    }
  }
}

export function loadGraphPayload(raw: unknown): { graph: KnowledgeGraph | null; issues: GraphIssue[] } {
  const result = validateGraph(raw);
  if (!result.success || !result.data) {
    return { graph: null, issues: result.issues };
  }
  return { graph: result.data, issues: result.issues };
}

async function loadOptional(projectId: string, kind: string): Promise<unknown | null> {
  try {
    return await fetchGraph(projectId, kind);
  } catch {
    return null;
  }
}

/** Pull every saved map for this project into the store. Missing maps (new empty projects) stay empty. */
export async function refreshGraphs(projectId: string, projectPath?: string): Promise<void> {
  const { setGraph, setDomainGraph, setFeatureTrace, setArchitecture, setDataFlow, setUiCanvas, setPluginDocs } =
    useSyncRateStore.getState();
  const knowledge = await loadOptional(projectId, "knowledge");
  const { graph, issues } = knowledge ? loadGraphPayload(knowledge) : { graph: null, issues: [] as GraphIssue[] };
  setDomainGraph(loadGraphPayload(await loadOptional(projectId, "domain")).graph);
  setGraph(graph, issues);
  setFeatureTrace(readFeatureTrace(await loadOptional(projectId, "feature-trace")));
  setArchitecture(readArchitecture(await loadOptional(projectId, "architecture")));
  setDataFlow(validateDataFlowGraph(await loadOptional(projectId, "dataflow")).graph);
  setUiCanvas(readUiCanvas(await loadOptional(projectId, "ui")));
  const { pluginGraphKinds } = await import("./pluginMounts");
  const docs: Record<string, unknown> = {};
  for (const kind of pluginGraphKinds()) {
    const raw = await loadOptional(projectId, kind);
    if (raw) docs[kind] = raw;
  }
  setPluginDocs(docs);
  await refreshChanges(projectPath);
  await refreshTour(projectPath);
}

/** Accept, reject, discard, or clear tracked changes, then reload the maps. */
export async function resolveTrackedChanges(ids: string[], action: ResolveAction): Promise<void> {
  const { session, setChanges, setError } = useSyncRateStore.getState();
  if (!session || !ids.length) return;
  try {
    setChanges(await resolveMapChanges(session.projectPath, ids, action));
    if (action !== "clear") await refreshGraphs(session.projectId, session.projectPath);
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err));
  }
}

/** Save an edit to a map item; the sidecar records it as a pending change. */
export async function saveMapEdit(input: { view: ChangeView; nodeId: string; itemKind?: string; field: string; value: unknown; label?: string }): Promise<void> {
  const { session, setChanges, setError } = useSyncRateStore.getState();
  if (!session) return;
  try {
    setChanges(await editMapItem({ path: session.projectPath, ...input }));
    await refreshGraphs(session.projectId, session.projectPath);
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err));
    throw err;
  }
}

/** Add a map item (UI element, …) and track it as a pending change. */
export async function saveMapAdd(input: {
  view: ChangeView;
  itemKind: string;
  parentId?: string;
  item: Record<string, unknown>;
  label?: string;
  note?: string;
}): Promise<void> {
  const { session, setChanges, setError } = useSyncRateStore.getState();
  if (!session) return;
  try {
    setChanges(await addMapItem({ path: session.projectPath, ...input }));
    await refreshGraphs(session.projectId, session.projectPath);
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err));
    throw err;
  }
}

/** Remove a map item and track it as a pending change. */
export async function saveMapRemove(input: {
  view: ChangeView;
  nodeId: string;
  itemKind?: string;
  label?: string;
  note?: string;
}): Promise<void> {
  const { session, setChanges, setError } = useSyncRateStore.getState();
  if (!session) return;
  try {
    setChanges(await removeMapItem({ path: session.projectPath, ...input }));
    await refreshGraphs(session.projectId, session.projectPath);
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err));
    throw err;
  }
}

/** Persist a drop-in plugin document (notes, api-surface, …) and refresh local pluginDocs. */
export async function savePluginDoc(kind: string, graph: unknown): Promise<void> {
  const { session, pluginDocs, setPluginDocs, setError } = useSyncRateStore.getState();
  if (!session) throw new Error("No project open");
  try {
    await putGraphDoc({
      projectId: session.projectId,
      path: session.projectPath,
      kind,
      graph,
    });
    setPluginDocs({ ...pluginDocs, [kind]: graph });
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err));
    throw err;
  }
}
