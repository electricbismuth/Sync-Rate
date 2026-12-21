import { useEffect, useState } from "react";
import { NEEDS_BUILD } from "@sync-rate/schema/changes";
import { ThemeProvider } from "./themes";
import { refreshChanges, refreshPlugins, useSyncRateStore, type ViewMode } from "./syncRateStore";
import { fetchHealth, readToken, writeToken } from "./lib/syncRateApi";
import { localPluginNav, PLUGIN_MOUNTS } from "./pluginMounts";
import SrTokenGate from "./components/SrTokenGate";
import SrStartup from "./components/SrStartup";
import SrCodeMapView from "./components/SrCodeMapView";
import SrFlowsView from "./components/SrFlowsView";
import SrFeatureTraceView from "./components/SrFeatureTraceView";
import SrArchitectureView from "./components/SrArchitectureView";
import SrSettingsPanel from "./components/SrSettingsPanel";
import SrAgentPanel from "./components/SrAgentPanel";
import SrSyncUpPanel from "./components/SrSyncUpPanel";
import { SrUiInfo } from "./components/SrUiView";
import { useSyncJobPoller } from "./lib/useSyncJobPoller";
import { useBuildTaskPoller } from "./lib/useBuildTaskPoller";
import { useAgentAudio } from "./lib/useAgentAudio";
import SrSearchBar from "./components/SrSearchBar";
import SrNodeInfo from "./components/SrNodeInfo";
import SrProjectOverview from "./components/SrProjectOverview";
import SrWarningBanner from "./components/SrWarningBanner";
import SrCodePreview from "./components/SrCodePreview";
import SrTracePane from "./components/SrTracePane";
import SrArchInfo from "./components/SrArchInfo";
import SrSidePane from "./components/SrSidePane";
import SrProjectMenu from "./components/SrProjectMenu";
import SrHelpMenu from "./components/SrHelpMenu";
import SrTourCard from "./components/SrTourCard";
import SrLineageMap from "./components/SrLineageMap";
import SrWalkthrough from "./components/SrWalkthrough";

const CORE_VIEWS: Array<{ id: ViewMode; label: string }> = [
  { id: "feature-trace", label: "Feature Trace" },
  { id: "architecture", label: "Architecture" },
  { id: "flows", label: "Flows" },
  { id: "code-map", label: "Code Map" },
];

/** Map views that share the resizable right pane. */
const PANE_VIEWS = new Set<ViewMode>(["code-map", "flows", "architecture", "feature-trace", "ui"]);

const TAIL_VIEWS: Array<{ id: ViewMode; label: string }> = [
  { id: "sync", label: "Sync up" },
  { id: "agent", label: "Agent" },
  { id: "settings", label: "Settings" },
];

function ShellInner() {
  const [authed, setAuthed] = useState(false);
  const session = useSyncRateStore((s) => s.session);
  const view = useSyncRateStore((s) => s.view);
  const setView = useSyncRateStore((s) => s.setView);
  const selectedNodeId = useSyncRateStore((s) => s.selectedNodeId);
  const graphIssues = useSyncRateStore((s) => s.graphIssues);
  const status = useSyncRateStore((s) => s.status);
  const syncRunning = useSyncRateStore((s) => s.syncJob?.status === "running");
  const buildRunning = useSyncRateStore((s) => s.buildTask?.status === "running");
  const codePreview = useSyncRateStore((s) => s.codePreview);
  const openFeatureCards = useSyncRateStore((s) => s.openFeatureCards);
  const lineage = useSyncRateStore((s) => s.lineage);
  const closeLineage = useSyncRateStore((s) => s.closeLineage);
  const pluginViews = useSyncRateStore((s) => s.pluginViews);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const setAgentMode = useSyncRateStore((s) => s.setAgentMode);
  const archSelectedId = useSyncRateStore((s) => s.archSelectedId);
  const selectedTraceItemId = useSyncRateStore((s) => s.selectedTraceItemId);
  const uiSelected = useSyncRateStore((s) => s.uiSelected);
  const paneTab = useSyncRateStore((s) => s.sidePaneTab);
  const setSidePaneTab = useSyncRateStore((s) => s.setSidePaneTab);
  const paneSummary = useSyncRateStore((s) => s.paneSummary);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const clearPaneReturn = useSyncRateStore((s) => s.clearPaneReturn);
  useSyncJobPoller();
  useBuildTaskPoller();
  // Keep TTS/mic alive across Ask map navigation (Agent full page ↔ side pane).
  useAgentAudio();

  useEffect(() => {
    const token = readToken();
    if (!token) return;
    void fetchHealth()
      .then(() => {
        writeToken(token);
        setAuthed(true);
      })
      .catch(() => setAuthed(false));
  }, []);

  useEffect(() => {
    if (authed) void refreshPlugins();
  }, [authed]);

  // Top nav only mounts after a project is open — refresh again so plugin tabs
  // are not stuck empty until the user opens Settings.
  useEffect(() => {
    if (authed && session) void refreshPlugins();
  }, [authed, session?.projectId]);

  useEffect(() => {
    if (session) void refreshChanges(session.projectPath);
  }, [session?.projectPath]);

  // Map / UI clicks open Details only when the Agent tab is not already open.
  // Ask navigation sets sidePaneTab to "agent" so the chat stays visible.
  useEffect(() => {
    if (!(selectedNodeId || archSelectedId || selectedTraceItemId || uiSelected)) return;
    showSummary(false);
    if (paneTab === "agent") return;
    setSidePaneTab("details");
  }, [selectedNodeId, archSelectedId, selectedTraceItemId, uiSelected, paneTab, setSidePaneTab, showSummary]);

  if (!authed) return <SrTokenGate onReady={() => setAuthed(true)} />;
  if (!session) return <SrStartup />;

  const fromApi = pluginViews
    .filter((v) => v.primary && v.mount && PLUGIN_MOUNTS[v.mount])
    .map((v) => ({
      id: PLUGIN_MOUNTS[v.mount].view,
      label: v.label,
      title: v.description,
      mount: v.mount,
    }));
  // Until /api/plugins lands, show only the built-in UI tab. Drop-ins stay off until
  // the sidecar reports them enabled (bundled plugins default to off).
  const pluginNav =
    fromApi.length > 0
      ? fromApi
      : localPluginNav()
          .filter((v) => v.mount === "ui-canvas")
          .map((v) => ({ id: v.id, label: v.label, title: undefined as string | undefined }));
  const views: Array<{ id: ViewMode; label: string; title?: string }> = [...CORE_VIEWS, ...pluginNav, ...TAIL_VIEWS];
  const PluginView = Object.values(PLUGIN_MOUNTS).find((m) => m.view === view)?.component;
  const proposed = changes.filter((c) => c.status === "proposed").length;
  const waiting = changes.filter((c) => NEEDS_BUILD.has(c.status)).length;
  const showLineage = Boolean(lineage) && (view === "code-map" || view === "flows");

  return (
    <div className="h-full flex flex-col">
      <header className="sr-gui-header shrink-0 flex flex-wrap items-center gap-3 px-4 py-2 border-b border-border-subtle bg-panel/80">
        <div className="flex items-center gap-2">
          <img
            src="/icon-192.png"
            alt=""
            width={28}
            height={28}
            className="h-7 w-7 rounded-md object-cover shrink-0"
            data-testid="sync-rate-logo"
          />
          <div className="font-heading font-semibold text-accent tracking-wide">Sync Rate</div>
          <SrProjectMenu />
        </div>
        <nav className="flex flex-wrap items-center gap-1">
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              title={v.title}
              onClick={() => {
                clearPaneReturn();
                if (v.id === "feature-trace") openFeatureCards();
                else setView(v.id);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs ${
                view === v.id ? "bg-accent/15 text-accent" : "text-text-secondary hover:bg-elevated"
              }`}
            >
              {v.label}
              {v.id === "sync" && syncRunning && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />}
              {v.id === "agent" && buildRunning && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />}
            </button>
          ))}
          <SrHelpMenu />
        </nav>
        <div className="flex-1 max-w-md">
          {(view === "code-map" || view === "flows") && !showLineage && <SrSearchBar />}
        </div>
        {(proposed > 0 || waiting > 0) && (
          <button
            type="button"
            onClick={() => {
              setAgentMode("build");
              setView("agent");
            }}
            className="rounded-lg px-3 py-1.5 text-xs border border-amber-400/50 text-amber-300 hover:bg-amber-400/10"
            title="Open Build mode to review and build your changes"
            data-testid="changes-bar"
          >
            {proposed > 0 ? `${proposed} proposed` : ""}
            {proposed > 0 && waiting > 0 ? " · " : ""}
            {waiting > 0 ? `${waiting} waiting for build` : ""}
          </button>
        )}
      </header>
      <SrWarningBanner issues={graphIssues} />
      {status && <div className="px-4 py-1 text-[11px] text-text-muted border-b border-border-subtle">{status}</div>}
      <div className="flex-1 min-h-0 flex relative">
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {showLineage && lineage && (
            <div className="h-full p-3">
              <SrLineageMap
                key={lineage.nonce}
                functionId={lineage.functionId}
                variableId={lineage.varId}
                onBack={closeLineage}
                backLabel={view === "flows" ? "Back to Flows" : "Back to Code Map"}
              />
            </div>
          )}
          {!showLineage && view === "code-map" && <SrCodeMapView />}
          {!showLineage && view === "flows" && <SrFlowsView />}
          {view === "architecture" && <SrArchitectureView />}
          {view === "feature-trace" && <SrFeatureTraceView />}
          {PluginView && <PluginView />}
          {view === "sync" && <SrSyncUpPanel />}
          {view === "agent" && <SrAgentPanel />}
          {view === "settings" && <SrSettingsPanel />}
        </main>
        {PANE_VIEWS.has(view) && !codePreview && (
          <SrSidePane
            id="details"
            header={(["details", "agent"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSidePaneTab(tab)}
                data-testid={`pane-tab-${tab}`}
                className={`sr-btn rounded-md px-2.5 py-1 text-xs ${
                  paneTab === tab
                    ? "sr-choice-on border border-accent bg-accent/20 text-accent ring-2 ring-accent/40"
                    : "border border-transparent text-text-secondary hover:bg-elevated"
                }`}
                aria-pressed={paneTab === tab}
              >
                {tab === "details" ? "Details" : "Agent"}
                {tab === "agent" && buildRunning && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />}
              </button>
            ))}
          >
            {paneTab === "agent" ? (
              <SrAgentPanel />
            ) : paneSummary ? (
              <SrProjectOverview />
            ) : view === "architecture" ? (
              <SrArchInfo />
            ) : view === "feature-trace" ? (
              <SrTracePane />
            ) : view === "ui" ? (
              <SrUiInfo />
            ) : selectedNodeId ? (
              <SrNodeInfo />
            ) : (
              <SrProjectOverview />
            )}
          </SrSidePane>
        )}
        {codePreview && <SrCodePreview />}
      </div>
      <SrWalkthrough />
      <SrTourCard />
    </div>
  );
}

export default function SyncRateShell() {
  return (
    <ThemeProvider>
      <ShellInner />
    </ThemeProvider>
  );
}
