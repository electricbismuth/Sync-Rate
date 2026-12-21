import { useMemo, useState } from "react";
import { startSyncJob } from "../lib/syncRateApi";
import { traceCoverage } from "../lib/srTrace";
import { useSyncRateStore } from "../syncRateStore";

type Tab = "uncovered" | "gaps" | "covered";

function tone(pct: number): string {
  return pct >= 90
    ? "border-emerald-400/50 text-emerald-300 bg-emerald-400/10"
    : pct >= 60
      ? "border-amber-400/50 text-amber-200 bg-amber-400/10"
      : "border-red-400/50 text-red-300 bg-red-400/10";
}

/** Coverage badge + popover: how much of the Code Map the Feature Trace reaches, and what is missing. */
export default function SrTraceCoverage() {
  const doc = useSyncRateStore((s) => s.featureTrace);
  const graph = useSyncRateStore((s) => s.graph);
  const session = useSyncRateStore((s) => s.session);
  const running = useSyncRateStore((s) => s.syncJob?.status === "running");
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setError = useSyncRateStore((s) => s.setError);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const selectTraceItem = useSyncRateStore((s) => s.selectTraceItem);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("uncovered");
  const report = useMemo(() => (doc ? traceCoverage(doc, graph) : null), [doc, graph]);
  if (!report) return null;

  const missing = report.uncovered.length + report.gapItems.length;
  const fill = async () => {
    if (!session) return;
    try {
      setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["feature-trace"] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const filesLabel = report.files.pct === null ? "no Code Map loaded" : `${report.files.covered} of ${report.files.total} Code Map files`;
  const lists = { uncovered: report.uncovered, gaps: report.gapItems, covered: report.covered };

  return (
    <div className="relative" data-testid="coverage-trace">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`px-2 py-0.5 text-[11px] rounded-full border ${tone(report.pct)}`}
        title={`Feature Trace reaches ${filesLabel}. ${report.touchpoints.traced} of ${report.touchpoints.total} touchpoints are traced to code.`}
        data-testid="coverage-badge"
      >
        Coverage {report.pct}%{missing > 0 ? ` · ${missing} missing` : ""}
      </button>
      {open && (
        <div
          className="absolute right-0 z-40 mt-2 w-[30rem] max-w-[90vw] max-h-[70vh] overflow-hidden flex flex-col rounded-lg bg-surface shadow-xl border border-border-subtle text-xs"
          data-testid="coverage-panel"
        >
          <div className="p-3 border-b border-border-subtle space-y-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-text-primary">Feature Trace coverage</span>
              <span className="text-text-muted">{filesLabel}</span>
              <button type="button" className="ml-auto text-text-muted hover:text-text-primary" onClick={() => setOpen(false)} aria-label="Close coverage">✕</button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {([
                ["Code Map files", report.files.pct ?? 0, report.files.pct === null],
                ["Touchpoints traced", report.touchpoints.pct, false],
                ["Features traced", report.features.pct, false],
              ] as const).map(([label, value, na]) => (
                <div key={label} className={`rounded border px-1 py-1 ${na ? "border-border-subtle text-text-muted" : tone(value)}`}>
                  <div className="text-sm font-semibold">{na ? "—" : `${value}%`}</div>
                  <div className="text-[10px] opacity-80">{label}</div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {(["uncovered", "gaps", "covered"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  data-testid={`coverage-tab-${k}`}
                  className={`px-2 py-0.5 rounded-full border ${tab === k ? "border-accent bg-accent/15 text-accent" : "border-border-subtle text-text-secondary"}`}
                >
                  {k === "uncovered" ? "Uncovered" : k === "gaps" ? "Gaps" : "Covered"} {lists[k].length}
                </button>
              ))}
            </div>
          </div>
          <ul className="overflow-y-auto p-2 space-y-1 min-h-0" data-testid="coverage-list">
            {lists[tab].length === 0 && <li className="text-text-muted px-1 py-2">Nothing here.</li>}
            {tab === "uncovered" && report.uncovered.slice(0, 400).map((item) => (
              <li key={item.file} className="rounded px-2 py-1 hover:bg-elevated">
                <button type="button" className="w-full text-left" onClick={() => openCodePreview(item.file, 1)} title={`Open ${item.file}`}>
                  <div className="truncate text-text-primary">{item.name}</div>
                  <div className="text-[10px] text-text-muted truncate">{item.file} · not in any feature</div>
                </button>
              </li>
            ))}
            {tab === "gaps" && report.gapItems.slice(0, 400).map((item) => (
              <li key={item.id} className="rounded px-2 py-1 hover:bg-elevated">
                <button type="button" className="w-full text-left" onClick={() => { selectTraceItem(item.id); setOpen(false); }}>
                  <div className="truncate text-text-primary">⚠ {item.label}</div>
                  <div className="text-[10px] text-text-muted truncate">{item.gaps} gap{item.gaps === 1 ? "" : "s"} in the chain</div>
                </button>
              </li>
            ))}
            {tab === "covered" && report.covered.slice(0, 400).map((item) => (
              <li key={item.file} className="rounded px-2 py-1 hover:bg-elevated">
                <button type="button" className="w-full text-left" onClick={() => openCodePreview(item.file, 1)} title={`Open ${item.file}`}>
                  <div className="truncate text-text-primary">{item.name}</div>
                  <div className="text-[10px] text-text-muted truncate">{item.features.join(", ")}</div>
                </button>
              </li>
            ))}
          </ul>
          <div className="p-2 border-t border-border-subtle flex items-center gap-2">
            <span className="text-text-muted">Files are matched by path.</span>
            {missing > 0 && (
              <button
                type="button"
                disabled={running || !session}
                onClick={() => void fill()}
                className="ml-auto px-2.5 py-1 rounded-md bg-accent/20 text-accent border border-accent/40 hover:bg-accent/30 disabled:opacity-50"
                data-testid="coverage-fill"
              >
                {running ? "A sync is running" : `Rebuild Feature Trace to fill ${missing} gap${missing === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
