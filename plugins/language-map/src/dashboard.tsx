import { useEffect, useState, type ComponentType } from "react";
import type { PluginHost } from "@sync-rate/plugin-sdk";
import {
  countLanguages,
  pathUnderLocation,
  readLanguageMapDoc,
  type ArchLanguageCell,
  type FileNodeRow,
  type LanguageCount,
  type LanguageMapDoc,
  type LanguageMapSnapshot,
} from "./types";

export interface LanguageMapDashboardPlugin {
  mount: string;
  viewId: string;
  label: string;
  graphKind: string;
  Component: ComponentType<{ host: PluginHost }>;
  readDoc: (raw: unknown) => LanguageMapDoc | null;
}

/** Distinct bar colors from the theme accent family (no purple/glow defaults). */
const BAR_TONES = [
  "bg-accent",
  "bg-emerald-600/80",
  "bg-sky-600/80",
  "bg-amber-600/80",
  "bg-rose-700/70",
  "bg-teal-700/80",
  "bg-stone-500/80",
  "bg-lime-700/70",
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function loadSnapshot(host: PluginHost): Promise<LanguageMapSnapshot> {
  // Code Map file inventory via DuckDB graph query (required path).
  const fileRows = (await host.queryNodes("knowledge", "file")) as FileNodeRow[];
  const paths = fileRows
    .map((r) => String(r.filePath || r.name || "").trim())
    .filter(Boolean);
  const totals = countLanguages(paths);
  const totalFiles = totals.reduce((n, t) => n + t.files, 0);

  let projectLanguages: string[] = [];
  try {
    const knowledge = await host.getGraph("knowledge");
    const project = asRecord(asRecord(knowledge)?.project);
    if (Array.isArray(project?.languages)) {
      projectLanguages = project.languages.map(String).filter(Boolean);
    }
  } catch {
    /* optional */
  }

  let architecture: ArchLanguageCell[] = [];
  let architectureMissing = true;
  try {
    const archRaw = await host.getGraph("architecture");
    const arch = asRecord(archRaw);
    const zones = Array.isArray(arch?.zones) ? arch.zones : [];
    const containers = Array.isArray(arch?.containers) ? arch.containers : [];
    if (containers.length) {
      architectureMissing = false;
      const zoneName = (id: string) => {
        const z = zones.find((row) => asRecord(row)?.id === id);
        return String(asRecord(z)?.name || id || "—");
      };
      architecture = containers
        .map((c) => asRecord(c))
        .filter((c): c is Record<string, unknown> => Boolean(c))
        .map((c) => {
          const location = String(c.location || "");
          const under = paths.filter((p) => pathUnderLocation(p, location));
          const fromCode = countLanguages(under);
          const declared = Array.isArray(c.languages) ? c.languages.map(String).filter(Boolean) : [];
          return {
            containerId: String(c.id || c.name || ""),
            containerName: String(c.name || c.productName || "Container"),
            zoneName: zoneName(String(c.zoneId || "")),
            location,
            declared,
            fromCode,
            fileCount: under.length,
          };
        })
        .sort((a, b) => b.fileCount - a.fileCount || a.containerName.localeCompare(b.containerName));
    }
  } catch {
    architectureMissing = true;
  }

  return { projectLanguages, totals, totalFiles, architecture, architectureMissing };
}

function LanguageBars({ totals }: { totals: LanguageCount[] }) {
  const max = Math.max(...totals.map((t) => t.files), 1);
  return (
    <ul className="space-y-2">
      {totals.map((t, i) => (
        <li key={t.language} className="space-y-1">
          <div className="flex justify-between gap-2 text-xs">
            <span className="font-medium text-text-primary">{t.language}</span>
            <span className="text-text-muted">
              {t.files} file{t.files === 1 ? "" : "s"} · {Math.round(t.share * 100)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-elevated overflow-hidden border border-border-subtle/60">
            <div
              className={`h-full rounded-full ${BAR_TONES[i % BAR_TONES.length]}`}
              style={{ width: `${Math.max(4, (t.files / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function LanguageMapView({ host }: { host: PluginHost }) {
  const [snap, setSnap] = useState<LanguageMapSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    if (!host.projectId) {
      setSnap({
        projectLanguages: [],
        totals: [],
        totalFiles: 0,
        architecture: [],
        architectureMissing: true,
        error: "Open a project and run a code-first Sync up so the Code Map is queryable.",
      });
      return;
    }
    setBusy(true);
    try {
      setSnap(await loadSnapshot(host));
    } catch (err) {
      setSnap({
        projectLanguages: [],
        totals: [],
        totalFiles: 0,
        architecture: [],
        architectureMissing: true,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [host.projectId, host.projectPath]);

  if (!snap) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-text-muted" data-testid="language-map-loading">
        Loading languages from the Code Map…
      </div>
    );
  }

  if (snap.error && snap.totals.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-sm text-text-muted" data-testid="language-map-empty">
        <p>{snap.error}</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void refresh()}
          className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-text-secondary disabled:opacity-40"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto p-4 space-y-6" data-testid="language-map-view">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Languages</h2>
          <p className="text-xs text-text-secondary mt-1">
            File languages from <span className="font-mono">queryNodes(knowledge, file)</span>
            {snap.architectureMissing ? "" : ", matched to Architecture containers by location."}
          </p>
          {snap.projectLanguages.length > 0 && (
            <p className="text-[11px] text-text-muted mt-1">
              Code Map project.languages: {snap.projectLanguages.join(", ")}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void refresh()}
          className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-text-secondary hover:bg-elevated/60 disabled:opacity-40"
        >
          {busy ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      <section className="space-y-3 max-w-xl">
        <h3 className="text-sm font-semibold">Code Map mix</h3>
        {snap.totals.length === 0 ? (
          <p className="text-xs text-text-muted">No file nodes with known extensions yet. Run Sync up (code-first).</p>
        ) : (
          <>
            <p className="text-[11px] text-text-muted">{snap.totalFiles} source files with a known language</p>
            <LanguageBars totals={snap.totals} />
          </>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Architecture × languages</h3>
        {snap.architectureMissing ? (
          <p className="text-xs text-text-muted">
            No Architecture map yet. Run Sync up with Architecture, then Refresh — containers list languages and we
            count Code Map files under each container location.
          </p>
        ) : snap.architecture.length === 0 ? (
          <p className="text-xs text-text-muted">Architecture has no containers.</p>
        ) : (
          <div className="rounded-xl border border-border-subtle overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-elevated/60 text-text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Container</th>
                  <th className="px-3 py-2 font-medium">Zone</th>
                  <th className="px-3 py-2 font-medium">Location</th>
                  <th className="px-3 py-2 font-medium">Declared</th>
                  <th className="px-3 py-2 font-medium">From Code Map</th>
                </tr>
              </thead>
              <tbody>
                {snap.architecture.map((row) => (
                  <tr key={row.containerId} className="border-t border-border-subtle/80 align-top">
                    <td className="px-3 py-2 font-medium text-text-primary">{row.containerName}</td>
                    <td className="px-3 py-2 text-text-secondary">{row.zoneName}</td>
                    <td className="px-3 py-2 font-mono text-text-muted">{row.location || "—"}</td>
                    <td className="px-3 py-2 text-text-secondary">
                      {row.declared.length ? row.declared.join(", ") : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {row.fromCode.length === 0 ? (
                        <span className="text-text-muted">No matched files</span>
                      ) : (
                        <ul className="space-y-0.5">
                          {row.fromCode.map((c) => (
                            <li key={c.language} className="text-text-secondary">
                              <span className="text-text-primary">{c.language}</span>
                              <span className="text-text-muted"> · {c.files}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

const dashboardPlugin: LanguageMapDashboardPlugin = {
  mount: "language-map",
  viewId: "languages",
  label: "Languages",
  graphKind: "language-map",
  Component: LanguageMapView,
  readDoc: readLanguageMapDoc,
};

export default dashboardPlugin;
