import { useEffect, useRef, useState } from "react";
import { useSyncRateStore } from "../syncRateStore";
import {
  fetchAgents,
  fetchPlugins,
  startSyncJob,
  stopSyncJob,
  type AgentAccess,
  type AgentProviderInfo,
  type AgentSettings,
  type PluginSyncPhaseInfo,
  type ScannerKind,
  type SyncPhaseState,
} from "../lib/syncRateApi";
import {
  AGENT_PHASE_OPTIONS,
  DEFAULT_AGENT_PHASES,
  SCANNER_OPTIONS,
  readStoredScanner,
  storeScanner,
  togglePhaseChoice,
} from "../lib/srSyncPhasesUi";

const ACCESS: Array<{ id: AgentAccess; label: string }> = [
  { id: "read", label: "Read / plan only" },
  { id: "write", label: "Write (recommended)" },
  { id: "full", label: "Full access (auto-approve tools)" },
];

const STATUS_STYLE: Record<SyncPhaseState["status"], string> = {
  pending: "text-text-muted border-border-subtle",
  running: "text-accent border-accent/50 animate-pulse",
  done: "text-emerald-300 border-emerald-400/40",
  failed: "text-red-300 border-red-400/40",
  skipped: "text-text-muted border-border-subtle line-through",
};

function elapsed(p: SyncPhaseState): string {
  if (!p.startedAt) return "";
  const end = p.endedAt ? Date.parse(p.endedAt) : Date.now();
  const s = Math.max(0, Math.round((end - Date.parse(p.startedAt)) / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

/** Sync up: code-first scan always runs first, then the selected agent phases. */
export default function SrSyncUpPanel() {
  const session = useSyncRateStore((s) => s.session);
  const job = useSyncRateStore((s) => s.syncJob);
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [providers, setProviders] = useState<AgentProviderInfo[]>([]);
  const [phases, setPhases] = useState<string[]>(DEFAULT_AGENT_PHASES);
  const [pluginPhases, setPluginPhases] = useState<PluginSyncPhaseInfo[]>([]);
  const [scanner, setScanner] = useState<ScannerKind>(() => readStoredScanner());
  const [access, setAccess] = useState<AgentAccess>("write");
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void fetchAgents()
      .then((d) => {
        setSettings(d.settings);
        setProviders(d.providers);
        if (d.settings.access === "read" || d.settings.access === "write" || d.settings.access === "full") {
          setAccess(d.settings.access);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
    void fetchPlugins()
      .then((snap) => setPluginPhases(Array.isArray(snap.syncPhases) ? snap.syncPhases : []))
      .catch(() => setPluginPhases([]));
  }, []);

  const phaseOrder = [...AGENT_PHASE_OPTIONS.map((p) => p.id), ...pluginPhases.map((p) => p.id)];

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [job?.log.length]);

  const running = job?.status === "running";
  const provider = providers.find((p) => p.id === settings?.provider);

  const onStart = async () => {
    if (!session || !settings) return;
    setError(null);
    try {
      storeScanner(scanner);
      setSyncJob(
        await startSyncJob({
          path: session.projectPath,
          provider: settings.provider,
          model: settings.model,
          access,
          phases,
          scanner,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const onStop = async () => {
    if (!job) return;
    try {
      setSyncJob(await stopSyncJob(job.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const toggle = (id: string) => setPhases((cur) => togglePhaseChoice(cur, id, phaseOrder));

  const totalTokens = job?.phases.reduce((n, p) => n + (p.tokens ?? 0), 0) ?? 0;

  return (
    <div className="h-full overflow-auto p-4 space-y-5">
      <div>
        <h2 className="font-heading text-lg font-semibold">Sync up</h2>
        <p className="text-xs text-text-secondary mt-1">
          Step 1 is always a code-first scan (inventory and Code Map, zero agent tokens). The agent then builds the
          judgment-heavy maps you pick below, one at a time.
        </p>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Code scan</h3>
        <p className="text-xs text-text-muted">How Sync Rate builds the Code Map before any agent work.</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
          {SCANNER_OPTIONS.map((opt) => (
            <label key={opt.id} className="flex items-start gap-2 text-xs">
              <input
                type="radio"
                name="sr-code-scan"
                disabled={running}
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
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Agent phases</h3>
          {AGENT_PHASE_OPTIONS.map((p) => (
            <label key={p.id} className="flex items-start gap-2 text-xs">
              <input type="checkbox" disabled={running} checked={phases.includes(p.id)} onChange={() => toggle(p.id)} className="mt-0.5" />
              <span>
                <span className="text-text-primary">{p.label}</span>
                <span className="block text-text-muted">{p.hint}</span>
              </span>
            </label>
          ))}
          {pluginPhases.length > 0 && (
            <>
              <h3 className="text-sm font-semibold pt-2">Plugin phases</h3>
              <p className="text-[11px] text-text-muted">
                Starters write JSON with no agent. Agent phases map API routes or security features from the Code Map.
              </p>
              {pluginPhases.map((p) => (
                <label key={p.id} className="flex items-start gap-2 text-xs">
                  <input type="checkbox" disabled={running} checked={phases.includes(p.id)} onChange={() => toggle(p.id)} className="mt-0.5" />
                  <span>
                    <span className="text-text-primary">
                      {p.label}
                      {p.mode === "agent" ? " (agent)" : " (starter)"}
                    </span>
                    <span className="block text-text-muted">{p.hint || `Creates .sync-rate/${p.dataFile}`}</span>
                  </span>
                </label>
              ))}
            </>
          )}
        </div>
        <div className="space-y-2 text-xs">
          <h3 className="text-sm font-semibold">Agent</h3>
          <p className="text-text-secondary">
            {provider ? `${provider.label} / ${settings?.model}` : "Loading…"}{" "}
            <span className="text-text-muted">(change under Settings)</span>
          </p>
          {provider && !provider.available && (
            <p className="text-amber-300">Not installed, so only the code-first scan will run. Install: {provider.installCommand}</p>
          )}
          <label className="block text-text-muted">
            Permissions for this run
            <select
              disabled={running}
              className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
              value={access}
              onChange={(e) => setAccess(e.target.value as AgentAccess)}
            >
              {ACCESS.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </label>
          {settings?.workspaceFolder ? (
            <p className="text-text-muted">
              Workspace folder from Settings: <span className="font-mono text-text-secondary">{settings.workspaceFolder}</span>
            </p>
          ) : (
            <p className="text-text-muted">Default permission and optional folder restriction: Settings → Agent.</p>
          )}
        </div>
      </section>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={running || !settings || !session}
          onClick={() => void onStart()}
          className="rounded-lg bg-accent/90 hover:bg-accent text-on-accent font-medium px-4 py-2 text-sm disabled:opacity-40"
        >
          {running ? "Syncing…" : "Start Sync up"}
        </button>
        {running && (
          <button type="button" onClick={() => void onStop()} className="rounded-lg border border-red-400/40 text-red-300 px-4 py-2 text-sm">
            Stop
          </button>
        )}
      </div>

      {job && (
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>
              Job {job.id}: <span className="text-text-primary">{job.status}</span>
              {job.error ? ` (${job.error})` : ""}
            </span>
            {totalTokens > 0 && <span>{totalTokens.toLocaleString()} agent tokens</span>}
          </div>
          <ol className="space-y-2">
            {job.phases.map((p, i) => (
              <li key={p.id} className={`rounded-lg border px-3 py-2 text-xs ${STATUS_STYLE[p.status]}`}>
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{i + 1}. {p.label}</span>
                  <span>{p.status}{elapsed(p) ? ` · ${elapsed(p)}` : ""}</span>
                </div>
                {p.message && <p className="mt-1 text-text-secondary no-underline">{p.message}</p>}
              </li>
            ))}
          </ol>
          <div ref={logRef} className="max-h-72 overflow-auto rounded-lg bg-elevated/50 border border-border-subtle p-2 font-mono text-[11px] space-y-1">
            {job.log.length === 0 && <p className="text-text-muted">Waiting for output…</p>}
            {job.log.map((entry, i) => (
              <p
                key={i}
                className={
                  entry.kind === "error" ? "text-red-300" : entry.kind === "tool" ? "text-accent" : entry.kind === "text" ? "text-text-primary whitespace-pre-wrap" : "text-text-muted"
                }
              >
                <span className="text-text-muted">[{entry.phase}]</span> {entry.text}
              </p>
            ))}
          </div>
        </section>
      )}

      {error && <p className="text-xs text-red-300">{error}</p>}
    </div>
  );
}
