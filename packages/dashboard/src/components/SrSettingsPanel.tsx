import { useEffect, useState } from "react";
import {
  fetchAgents,
  saveAgentSettings,
  type AgentAccess,
  type AgentProviderInfo,
  type AgentSettings,
} from "../lib/syncRateApi";
import { getSupportRevealUntil, SYNC_RATE_SUPPORT_ID, unlockSupportMark } from "../lib/srSupportMark";
import { useSyncRateStore } from "../syncRateStore";
import SrAudioSettings from "./SrAudioSettings";
import SrPluginsSettings from "./SrPluginsSettings";
import SrThemeSettings from "./SrThemeSettings";

const ACCESS_OPTIONS: Array<{ id: AgentAccess; label: string; hint: string }> = [
  { id: "read", label: "Read / plan only", hint: "Ask-style: inspect the project, do not edit files." },
  {
    id: "write",
    label: "Write (recommended)",
    hint: "Edit files and run routine tools headlessly (Claude auto / Codex workspace-write). Antigravity Write skips permission prompts so it can write under .sync-rate/. Gemini Write is file edits only — use Full access if Gemini must run shell commands.",
  },
  { id: "full", label: "Full access", hint: "Auto-approve tools / wider sandbox — use carefully." },
];

export default function SrSettingsPanel() {
  const session = useSyncRateStore((s) => s.session);
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [providers, setProviders] = useState<AgentProviderInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [supportUntil, setSupportUntil] = useState(() => getSupportRevealUntil());
  const supportVisible = supportUntil > Date.now();

  useEffect(() => {
    setSupportUntil(getSupportRevealUntil());
  }, []);

  useEffect(() => {
    if (!supportUntil) return;
    const left = supportUntil - Date.now();
    if (left <= 0) {
      setSupportUntil(0);
      return;
    }
    const timer = window.setTimeout(() => setSupportUntil(0), left);
    return () => window.clearTimeout(timer);
  }, [supportUntil]);

  useEffect(() => {
    void fetchAgents()
      .then((data) => {
        setSettings({
          ...data.settings,
          access: data.settings.access ?? "write",
          workspaceFolder: data.settings.workspaceFolder ?? "",
        });
        setProviders(data.providers);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const onSave = async () => {
    if (!settings) return;
    setError(null);
    try {
      const res = await saveAgentSettings(settings);
      setSettings({
        ...res.settings,
        access: res.settings.access ?? "write",
        workspaceFolder: res.settings.workspaceFolder ?? "",
      });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const current = providers.find((p) => p.id === settings?.provider);

  return (
    <div className="h-full overflow-auto p-4 space-y-6">
      <div>
        <h2 className="font-heading text-lg font-semibold">Settings</h2>
        <p className="text-xs text-text-secondary mt-1">
          Agent platform, permissions, workspace folder, Kokoro audio, theme, and plugins.
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Agent</h3>
        {!settings ? (
          <p className="text-xs text-text-muted">Loading providers…</p>
        ) : (
          <>
            <label className="block text-xs text-text-muted">
              Platform
              <select
                className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
                value={settings.provider}
                onChange={(e) => setSettings({ ...settings, provider: e.target.value, model: providers.find((p) => p.id === e.target.value)?.defaultModel ?? "default" })}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}{p.available ? "" : " (not installed)"}
                  </option>
                ))}
              </select>
            </label>
            {current && (
              <div className="text-xs text-text-secondary space-y-1">
                <p>{current.description}</p>
                {current.available ? (
                  <p className="font-mono text-text-muted">{current.binPath}</p>
                ) : (
                  <p>Install: <span className="font-mono">{current.installCommand}</span></p>
                )}
                <p className="text-text-muted">Sign-in: {current.authHint}</p>
                {current.id === "gemini" && (
                  <p className="text-amber-200/90">
                    Gemini Write auto-approves file edits only. For Sync up / Build steps that need shell commands, use Full access (yolo).
                  </p>
                )}
                {current.id === "antigravity" && (
                  <p className="text-text-muted">
                    Write and Full both use <span className="font-mono">--dangerously-skip-permissions</span>. Antigravity blocks headless writes under hidden folders like <span className="font-mono">.sync-rate/</span>, which Sync Rate needs for proposal.json.
                  </p>
                )}
              </div>
            )}
            <label className="block text-xs text-text-muted">
              Model
              <select
                className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
                value={settings.model}
                onChange={(e) => setSettings({ ...settings, model: e.target.value })}
              >
                {(current?.staticModels ?? []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </label>

            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-medium text-text-secondary">Default permission</div>
              <p className="text-[11px] text-text-muted">
                Used for Sync up and Build. Ask mode always stays read-only. Sync up can still override for one run.
              </p>
              <div className="flex flex-col gap-1.5">
                {ACCESS_OPTIONS.map((opt) => (
                  <label key={opt.id} className="flex items-start gap-2 text-xs rounded-lg px-2 py-1.5 hover:bg-elevated/60">
                    <input
                      type="radio"
                      name="agent-access"
                      className="mt-0.5"
                      checked={(settings.access ?? "write") === opt.id}
                      onChange={() => setSettings({ ...settings, access: opt.id })}
                    />
                    <span>
                      <span className="text-text-primary">{opt.label}</span>
                      <span className="block text-text-muted">{opt.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <label className="block text-xs text-text-muted pt-1">
              Restrict agent to folder (optional)
              <input
                className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm font-mono text-text-primary"
                placeholder="e.g. packages/dashboard  (leave blank for whole project)"
                value={settings.workspaceFolder ?? ""}
                onChange={(e) => setSettings({ ...settings, workspaceFolder: e.target.value })}
                spellCheck={false}
              />
              <span className="block mt-1 text-[11px] text-text-muted">
                Relative to the open project
                {session?.projectPath ? (
                  <>
                    {" "}
                    (<span className="font-mono">{session.projectPath}</span>)
                  </>
                ) : null}
                . Must exist as a folder. Empty = project root. Agents still see Sync Rate maps under{" "}
                <span className="font-mono">.sync-rate/</span> via prompts; the CLI workspace/cwd is this folder.
              </span>
            </label>

            <button type="button" onClick={() => void onSave()} className="rounded-lg bg-accent/90 text-on-accent text-sm font-medium px-3 py-1.5">
              {saved ? "Saved" : "Save agent settings"}
            </button>
          </>
        )}
      </section>

      <SrAudioSettings />
      <SrThemeSettings onSupportUnlock={() => setSupportUntil(unlockSupportMark())} />
      <SrPluginsSettings />
      {error && <p className="text-xs text-red-300">{error}</p>}
      {supportVisible && (
        <div
          className="mt-4 rounded-lg border border-border-subtle bg-elevated/50 px-3 py-2 space-y-1"
          data-testid="support-mark"
        >
          <div className="text-[10px] uppercase tracking-wide text-text-muted">Sync Rate support ID</div>
          <p className="font-mono text-sm text-text-primary select-all">{SYNC_RATE_SUPPORT_ID}</p>
        </div>
      )}
    </div>
  );
}
