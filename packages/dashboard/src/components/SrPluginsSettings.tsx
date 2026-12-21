import { useEffect, useState } from "react";
import { fetchPlugins, setPluginEnabled, type PluginHealthInfo } from "../lib/syncRateApi";
import { refreshPlugins } from "../syncRateStore";

/** Settings section: every drop-in / built-in plugin with OK or Broken status and on/off. */
export default function SrPluginsSettings() {
  const [plugins, setPlugins] = useState<PluginHealthInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = async () => {
    const snap = await fetchPlugins();
    setPlugins(Array.isArray(snap.plugins) ? snap.plugins : []);
    await refreshPlugins();
  };

  useEffect(() => {
    void reload().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const onToggle = async (plugin: PluginHealthInfo, enabled: boolean) => {
    if (plugin.status !== "ok") return;
    setBusyId(plugin.id);
    setError(null);
    try {
      const snap = await setPluginEnabled(plugin.id, enabled);
      setPlugins(Array.isArray(snap.plugins) ? snap.plugins : []);
      await refreshPlugins();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-3" data-testid="plugins-settings">
      <div>
        <h3 className="text-sm font-semibold">Plugins</h3>
        <p className="text-[11px] text-text-secondary mt-1">
          Turn plugins on or off for tabs and Sync Up. Bundled plugins (Notes, API, Security, Languages)
          start <span className="font-medium">off</span>. Drop a folder under{" "}
          <span className="font-mono">plugins/</span>, then restart Sync Rate to discover new ones.
        </p>
      </div>
      {error && <p className="text-xs text-rose-300">{error}</p>}
      {!plugins && !error && <p className="text-xs text-text-muted">Loading plugins…</p>}
      {plugins && plugins.length === 0 && <p className="text-xs text-text-muted">No plugins registered.</p>}
      {plugins && plugins.length > 0 && (
        <ul className="space-y-2">
          {plugins.map((p) => {
            const on = p.enabled !== false;
            return (
              <li
                key={p.id}
                className={`rounded-xl border px-3 py-2 ${
                  p.status === "ok" ? "border-border-subtle bg-surface/60" : "border-rose-400/40 bg-rose-500/5"
                }`}
                data-testid={`plugin-row-${p.status}`}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium flex-1 min-w-0">{p.name}</span>
                  <span className="text-[10px] font-mono text-text-muted">{p.version}</span>
                  <span
                    className={`text-[10px] uppercase tracking-wide ${
                      p.status === "ok" ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {p.status === "ok" ? "OK" : "Broken"}
                  </span>
                  {p.status === "ok" && (
                    <label className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={busyId === p.id}
                        onChange={(e) => void onToggle(p, e.target.checked)}
                        data-testid={`plugin-enabled-${p.id}`}
                      />
                      {on ? "On" : "Off"}
                    </label>
                  )}
                </div>
                <p className="text-[11px] font-mono text-text-muted mt-0.5">{p.id}</p>
                {p.folder && <p className="text-[11px] text-text-muted">Folder: plugins/{p.folder}</p>}
                {p.syncPhase && (
                  <p className="text-[11px] text-text-secondary mt-0.5">
                    Sync Up phase: {p.syncPhase.label}
                    {p.syncPhase.mode === "agent" ? " (agent)" : p.syncPhase.mode === "skeleton" ? " (starter)" : ""}
                    {p.syncPhase.hint ? ` — ${p.syncPhase.hint}` : ""}
                  </p>
                )}
                {p.status === "broken" && p.error && <p className="text-[11px] text-rose-300 mt-1">{p.error}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
