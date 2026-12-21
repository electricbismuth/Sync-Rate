import { useEffect, useState } from "react";
import { refreshGraphs, useSyncRateStore } from "../syncRateStore";
import {
  createProject,
  fetchAgents,
  fetchPlugins,
  fetchSyncJob,
  openProject,
  startSyncJob,
  writeOpenProject,
  type AgentProviderInfo,
  type PluginSyncPhaseInfo,
  type ScannerKind,
  type SyncJobInfo,
} from "../lib/syncRateApi";
import {
  readAgentSetupDismissed,
  shouldShowAgentSetup,
  writeAgentSetupDismissed,
} from "../lib/srAgentSetup";
import { projectFolderName, readRecentProjects } from "../lib/srRecentProjects";
import { NEW_PROJECT_BUILD_GUIDE } from "../lib/srNewProject";
import {
  AGENT_PHASE_OPTIONS,
  DEFAULT_AGENT_PHASES,
  SCANNER_OPTIONS,
  readStoredScanner,
  storeScanner,
  togglePhaseChoice,
} from "../lib/srSyncPhasesUi";
import SrFolderBrowser from "./SrFolderBrowser";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type BrowseMode = "open" | "create" | null;
type EmptyProject = { projectId: string; projectPath: string; dataDir: string };

export default function SrStartup() {
  const [path, setPath] = useState("");
  const [browsing, setBrowsing] = useState<BrowseMode>(null);
  const [projectName, setProjectName] = useState("");
  const [busy, setBusy] = useState(false);
  const [recent] = useState(() => readRecentProjects());
  const [phases, setPhases] = useState<string[]>(DEFAULT_AGENT_PHASES);
  const [pluginPhases, setPluginPhases] = useState<PluginSyncPhaseInfo[]>([]);
  const [scanner, setScanner] = useState<ScannerKind>(() => readStoredScanner());
  const [emptyProject, setEmptyProject] = useState<EmptyProject | null>(null);
  const [syncOptionsOpen, setSyncOptionsOpen] = useState(false);
  const [providers, setProviders] = useState<AgentProviderInfo[]>([]);
  const [agentSetupDismissed, setAgentSetupDismissed] = useState(() => readAgentSetupDismissed());

  useEffect(() => {
    void fetchPlugins()
      .then((snap) => setPluginPhases(Array.isArray(snap.syncPhases) ? snap.syncPhases : []))
      .catch(() => setPluginPhases([]));
  }, []);

  useEffect(() => {
    void fetchAgents()
      .then((data) => setProviders(data.providers))
      .catch(() => setProviders([]));
  }, []);

  const showAgentSetup = shouldShowAgentSetup(providers, agentSetupDismissed);
  const installedProviders = providers.filter((p) => p.available);
  const missingProviders = providers.filter((p) => !p.available);

  const phaseOrder = [...AGENT_PHASE_OPTIONS.map((p) => p.id), ...pluginPhases.map((p) => p.id)];
  const setSession = useSyncRateStore((s) => s.setSession);
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setView = useSyncRateStore((s) => s.setView);
  const setStatus = useSyncRateStore((s) => s.setStatus);
  const setError = useSyncRateStore((s) => s.setError);
  const seedBuild = useSyncRateStore((s) => s.seedBuild);
  const error = useSyncRateStore((s) => s.error);
  const status = useSyncRateStore((s) => s.status);

  const enter = async (
    projectId: string,
    projectPath: string,
    dataDir: string,
    opts?: { view?: "feature-trace" | "agent" | "sync" },
  ) => {
    await refreshGraphs(projectId, projectPath);
    setSession({ projectId, projectPath, dataDir });
    setView(opts?.view ?? "feature-trace");
    writeOpenProject(projectPath);
    setEmptyProject(null);
  };

  const openAt = async (target: string) => {
    setBusy(true);
    setError(null);
    setStatus("Opening project…");
    setEmptyProject(null);
    try {
      const opened = await openProject(target);
      if (!opened.graphs.length) {
        setPath(target);
        setEmptyProject({ projectId: opened.projectId, projectPath: target, dataDir: opened.dataDir });
        setSyncOptionsOpen(true);
        setStatus("No maps yet. Open Sync options below, then Sync up — or open without syncing.");
        return;
      }
      await enter(opened.projectId, target, opened.dataDir);
      setStatus(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  const onOpen = async () => {
    if (!path.trim()) return;
    await openAt(path.trim());
  };

  const onOpenWithoutSync = async () => {
    if (!emptyProject) return;
    setBusy(true);
    setError(null);
    try {
      await enter(emptyProject.projectId, emptyProject.projectPath, emptyProject.dataDir);
      setStatus("Project opened. No maps yet: use Sync up when you are ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  /** Starts Sync up with the chosen agent phases; opens once code-first finishes. */
  const onSync = async () => {
    const target = (emptyProject?.projectPath || path).trim();
    if (!target) return;
    setBusy(true);
    setError(null);
    setStatus("Running code-first scan…");
    try {
      storeScanner(scanner);
      let job: SyncJobInfo = await startSyncJob({ path: target, phases, scanner });
      setSyncJob(job);
      const codeFirst = () => job.phases.find((p) => p.id === "code-first");
      while (codeFirst()?.status === "pending" || codeFirst()?.status === "running") {
        await wait(500);
        job = await fetchSyncJob(job.id);
        setSyncJob(job);
      }
      if (codeFirst()?.status !== "done") throw new Error(codeFirst()?.message || job.error || "code-first scan failed");
      await enter(job.projectId, target, job.dataDir, { view: "sync" });
      setStatus(job.status === "running" ? "Code Map ready. Agent phases are running under Sync up." : codeFirst()?.message ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  /** Parent folder chosen: make the project, open Agent → Build with the new-project guide. */
  const onCreateProject = async (parent: string) => {
    if (!projectName.trim()) {
      setError("Give the new project a folder name first.");
      return;
    }
    setBusy(true);
    setError(null);
    setStatus("Creating project…");
    setBrowsing(null);
    try {
      const made = await createProject(parent, projectName.trim());
      setPath(made.path);
      setProjectName("");
      await enter(made.projectId, made.path, made.dataDir, { view: "agent" });
      seedBuild("", NEW_PROJECT_BUILD_GUIDE);
      setStatus("New project ready. Tell the agent what to create, then propose → accept → build.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  const showPhasePicker = Boolean(emptyProject) || Boolean(path.trim());

  return (
    <div className="h-full flex items-center justify-center p-6">
      <div className="sr-hud glass w-full max-w-xl rounded-2xl p-6 space-y-5">
        <div>
          <a
            href="https://electricbismuth.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs uppercase tracking-[0.2em] text-accent hover:underline"
            data-testid="startup-brand-link"
          >
            Sync Rate
          </a>
          <h1 className="font-heading text-3xl font-semibold mt-1">Plan with maps. Build with an agent.</h1>
          <p className="text-sm text-text-secondary mt-2">
            Open an existing folder to Sync up, or create a new project and describe what you want the agent to build.
          </p>
        </div>

        {showAgentSetup && (
          <div
            className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 space-y-2"
            data-testid="startup-agent-setup"
            role="status"
          >
            <div className="text-[11px] uppercase tracking-wide text-amber-200/90">Set up an AI coding CLI</div>
            <p className="text-xs text-text-secondary">
              Sync Rate drives an agent CLI on your machine (Cursor, Claude Code, Codex, Gemini, or Antigravity). Install one,
              sign in once in a terminal, then after you open a project choose it under <span className="font-medium">Settings → Agent</span>.
            </p>
            {installedProviders.length > 0 ? (
              <p className="text-xs text-text-secondary">
                Detected:{" "}
                <span className="font-mono text-text-primary">
                  {installedProviders.map((p) => p.shortLabel).join(", ")}
                </span>
                . Open Settings after you open a project to pick the platform and permission level.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs text-text-secondary">
                {(missingProviders.length ? missingProviders : providers).slice(0, 5).map((p) => (
                  <li key={p.id} className="rounded-lg border border-border-subtle/70 bg-elevated/40 px-2 py-1.5">
                    <div className="font-medium text-text-primary">{p.label}</div>
                    <div className="font-mono text-[11px] text-text-muted break-all">Install: {p.installCommand}</div>
                    <div className="text-[11px] text-text-muted">{p.authHint}</div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className="rounded-lg bg-elevated hover:bg-accent/20 border border-border-subtle px-3 py-1.5 text-xs"
                data-testid="startup-agent-setup-dismiss"
                onClick={() => {
                  writeAgentSetupDismissed();
                  setAgentSetupDismissed(true);
                }}
              >
                Got it
              </button>
              {installedProviders[0]?.docsUrl && (
                <a
                  href={installedProviders[0].docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-elevated hover:bg-accent/20 border border-border-subtle px-3 py-1.5 text-xs text-text-secondary"
                >
                  Docs
                </a>
              )}
            </div>
          </div>
        )}

        {browsing === "open" && (
          <SrFolderBrowser
            onClose={() => setBrowsing(null)}
            onPick={(picked) => {
              setPath(picked);
              setBrowsing(null);
              setEmptyProject(null);
            }}
          />
        )}
        {browsing === "create" && (
          <div className="rounded-xl border border-accent/40 bg-accent/5 p-3 space-y-3" data-testid="startup-create-flow">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-text-muted">Create a new project</div>
              <p className="text-[11px] text-text-secondary mt-1">
                Name the folder, pick where it should live, then press Create and open. You will land in the Agent so you can describe the program.
              </p>
            </div>
            <label className="block text-xs text-text-muted">
              Project folder name
              <input
                className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
                placeholder="Folder name, like my-game"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                autoFocus
                data-testid="startup-project-name"
              />
            </label>
            <SrFolderBrowser
              title="Where should the project folder go?"
              pickLabel="Create and open"
              onClose={() => setBrowsing(null)}
              onPick={(parent) => void onCreateProject(parent)}
            />
          </div>
        )}

        {browsing !== "create" && (
          <>
            <label className="block text-xs text-text-muted">
              Project folder (absolute path)
              <input
                className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm font-mono"
                placeholder="/home/you/Projects/my-app"
                value={path}
                onChange={(e) => {
                  setPath(e.target.value);
                  setEmptyProject(null);
                }}
              />
            </label>
            {recent.length > 0 && (
              <div className="rounded-xl border border-border-subtle bg-surface/60 p-3 space-y-2" data-testid="startup-recent">
                <div className="text-[11px] uppercase tracking-wide text-text-muted">Recently opened</div>
                <ul className="space-y-1">
                  {recent.map((item) => (
                    <li key={item}>
                      <button
                        type="button"
                        disabled={busy}
                        title={item}
                        className="w-full text-left rounded-lg border border-border-subtle bg-elevated/70 px-3 py-2 hover:border-accent/40 hover:bg-accent/10 disabled:opacity-40"
                        onClick={() => {
                          setPath(item);
                          void openAt(item);
                        }}
                        data-testid="startup-recent-item"
                      >
                        <div className="text-sm font-medium truncate">{projectFolderName(item)}</div>
                        <div className="text-[11px] text-text-muted font-mono truncate">{item}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {showPhasePicker && browsing !== "create" && (
          <div
            className={`rounded-xl border ${
              emptyProject ? "border-accent/50 bg-accent/5" : "border-border-subtle bg-surface/60"
            }`}
            data-testid="startup-sync-phases"
          >
            <button
              type="button"
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-elevated/40 rounded-xl"
              aria-expanded={syncOptionsOpen}
              data-testid="startup-sync-options-toggle"
              onClick={() => setSyncOptionsOpen((open) => !open)}
            >
              <span
                className={`inline-block text-text-muted transition-transform ${syncOptionsOpen ? "rotate-90" : ""}`}
                aria-hidden="true"
              >
                ▸
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[11px] uppercase tracking-wide text-text-muted">
                  {emptyProject ? "No maps yet — Sync options" : "Sync options"}
                </span>
                <span className="block text-[11px] text-text-secondary truncate">
                  {syncOptionsOpen
                    ? "Code-first always runs. Pick scanner and agent maps."
                    : `${scanner === "tree-sitter" ? "Tree-sitter" : "Sync Rate"} scanner · ${phases.length} agent phase${phases.length === 1 ? "" : "s"}`}
                </span>
              </span>
            </button>
            {syncOptionsOpen && (
              <div className="px-3 pb-3 space-y-2 border-t border-border-subtle/70">
                <p className="pt-2 text-[11px] text-text-secondary">
                  Code-first (Code Map) always runs. Pick the scanner, then tick the agent maps you want after that.
                </p>
                <div className="space-y-1.5">
                  <div className="text-[11px] text-text-muted">Code scan</div>
                  <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                    {SCANNER_OPTIONS.map((opt) => (
                      <label key={opt.id} className="flex items-start gap-2 text-xs rounded-lg px-2 py-1.5 hover:bg-elevated/60">
                        <input
                          type="radio"
                          name="startup-code-scan"
                          disabled={busy}
                          checked={scanner === opt.id}
                          onChange={() => setScanner(opt.id)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="text-text-primary">{opt.label}</span>
                          <span className="block text-text-muted">{opt.hint}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {AGENT_PHASE_OPTIONS.map((p) => (
                    <label key={p.id} className="flex items-start gap-2 text-xs rounded-lg px-2 py-1.5 hover:bg-elevated/60">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={phases.includes(p.id)}
                        onChange={() => setPhases((cur) => togglePhaseChoice(cur, p.id, phaseOrder))}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="text-text-primary">{p.label}</span>
                        <span className="block text-text-muted">{p.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {pluginPhases.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] text-text-muted">Plugin phases (starters or agent maps)</div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {pluginPhases.map((p) => (
                        <label key={p.id} className="flex items-start gap-2 text-xs rounded-lg px-2 py-1.5 hover:bg-elevated/60">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={phases.includes(p.id)}
                            onChange={() => setPhases((cur) => togglePhaseChoice(cur, p.id, phaseOrder))}
                            className="mt-0.5"
                          />
                          <span>
                            <span className="text-text-primary">
                              {p.label}
                              {p.mode === "agent" ? " (agent)" : " (starter)"}
                            </span>
                            <span className="block text-text-muted">{p.hint || p.dataFile}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {browsing !== "create" && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setError(null);
                setBrowsing("create");
              }}
              className="rounded-lg bg-accent/90 hover:bg-accent text-on-accent font-medium px-4 py-2 text-sm disabled:opacity-40"
              data-testid="startup-create-project"
            >
              Create a new project
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBrowsing((v) => (v === "open" ? null : "open"))}
              className="rounded-lg bg-elevated hover:bg-accent/20 border border-border-subtle px-4 py-2 text-sm"
            >
              Browse
            </button>
            <button
              type="button"
              disabled={busy || !path.trim()}
              onClick={() => void onOpen()}
              className="rounded-lg bg-elevated hover:bg-accent/20 border border-border-subtle px-4 py-2 text-sm disabled:opacity-40"
            >
              Open
            </button>
            {emptyProject && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onOpenWithoutSync()}
                className="rounded-lg bg-elevated hover:bg-accent/20 border border-border-subtle px-4 py-2 text-sm disabled:opacity-40"
                data-testid="startup-open-without-sync"
              >
                Open without sync
              </button>
            )}
            <button
              type="button"
              disabled={busy || !(emptyProject || path.trim())}
              onClick={() => void onSync()}
              className="rounded-lg bg-elevated hover:bg-accent/20 border border-border-subtle px-4 py-2 text-sm disabled:opacity-40"
              data-testid="startup-sync-up"
            >
              Sync up
            </button>
          </div>
        )}
        {status && <p className="text-xs text-text-secondary">{status}</p>}
        {error && <p className="text-xs text-red-300">{error}</p>}
      </div>
    </div>
  );
}
