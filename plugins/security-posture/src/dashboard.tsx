import type { ComponentType } from "react";
import type { PluginHost } from "@sync-rate/plugin-sdk";
import { readSecurityPostureDoc, type RecommendationPriority, type SecurityPostureDoc } from "./types";

export interface SecurityPostureDashboardPlugin {
  mount: string;
  viewId: string;
  label: string;
  graphKind: string;
  Component: ComponentType<{ host: PluginHost }>;
  readDoc: (raw: unknown) => SecurityPostureDoc | null;
}

const PRIORITY_CLASS: Record<RecommendationPriority, string> = {
  high: "text-orange-300 border-orange-400/40 bg-orange-500/10",
  medium: "text-amber-300 border-amber-400/40 bg-amber-500/10",
  low: "text-sky-300 border-sky-400/40 bg-sky-500/10",
};

function SecurityPostureView({ host }: { host: PluginHost }) {
  const doc = (host.doc as SecurityPostureDoc | null) ?? null;
  const empty = !doc || (doc.features.length === 0 && doc.recommendations.length === 0);
  if (empty) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-sm text-text-muted" data-testid="security-posture-empty">
        No security posture yet. Tick Security posture under Sync up — the agent maps built-in controls and recommendations (no CVE scan).
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto p-4 space-y-6" data-testid="security-posture-view">
      {doc.summary ? <p className="text-xs text-text-secondary">{doc.summary}</p> : null}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Built-in security features</h3>
        {doc.features.length === 0 ? (
          <p className="text-xs text-text-muted">No features listed.</p>
        ) : (
          <ul className="space-y-2">
            {doc.features.map((f) => (
              <li key={f.id} className="rounded-xl border border-border-subtle bg-panel px-3 py-2">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-sm font-semibold">{f.name}</span>
                  {f.area ? <span className="text-[10px] uppercase tracking-wide text-text-muted">{f.area}</span> : null}
                </div>
                <p className="text-xs text-text-secondary mt-1 whitespace-pre-wrap">{f.how}</p>
                {f.evidence && f.evidence.length > 0 ? (
                  <p className="text-[10px] text-text-muted mt-1 font-mono">{f.evidence.join(" · ")}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Recommendations</h3>
        {doc.recommendations.length === 0 ? (
          <p className="text-xs text-text-muted">No recommendations.</p>
        ) : (
          <ul className="space-y-2">
            {doc.recommendations.map((r) => {
              const priority = r.priority || "medium";
              return (
                <li key={r.id} className={`rounded-xl border px-3 py-2 ${PRIORITY_CLASS[priority]}`}>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{r.title}</span>
                    <span className="text-[10px] uppercase tracking-wide opacity-80">{priority}</span>
                  </div>
                  <p className="text-xs mt-1 opacity-90 whitespace-pre-wrap">{r.summary}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

const dashboardPlugin: SecurityPostureDashboardPlugin = {
  mount: "security-posture",
  viewId: "security",
  label: "Security",
  graphKind: "security-posture",
  Component: SecurityPostureView,
  readDoc: readSecurityPostureDoc,
};

export default dashboardPlugin;
