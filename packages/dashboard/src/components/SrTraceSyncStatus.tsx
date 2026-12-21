import { useEffect, useState } from "react";
import { stopSyncJob } from "../lib/syncRateApi";
import { useSyncRateStore } from "../syncRateStore";
import { traceSyncState } from "../lib/srTraceSync";

/**
 * Generate status bar for the Feature Trace, wired to the existing Sync up job: while the
 * feature-trace phase runs it shows elapsed time, the latest log lines and Stop; when it ends
 * it shows the result until dismissed.
 */
export default function SrTraceSyncStatus() {
  const job = useSyncRateStore((s) => s.syncJob);
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setError = useSyncRateStore((s) => s.setError);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const state = traceSyncState(job);

  useEffect(() => {
    if (state.kind !== "running") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.kind]);

  if (state.kind === "idle") return null;
  if (state.kind !== "running" && dismissed === state.jobId) return null;

  const stop = async () => {
    if (!job) return;
    try {
      setSyncJob(await stopSyncJob(job.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div data-testid="ft-generate-status" className="max-w-[520px] rounded-lg border border-border-subtle bg-surface/95 px-3 py-2 text-xs shadow-lg">
      {state.kind === "running" && (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
            <span className="text-text-primary">
              {state.phase === "feature-trace" ? "Tracing features…" : `Syncing (${state.phaseLabel})…`}
              {state.startedAt ? ` (${Math.max(0, Math.round((now - state.startedAt) / 1000))}s)` : ""}
            </span>
            <button type="button" data-testid="ft-generate-stop" className="ml-auto px-2 py-0.5 rounded border border-border-subtle hover:bg-elevated" onClick={() => void stop()}>
              Stop
            </button>
          </div>
          {state.lines.map((line, i) => (
            <div key={i} className="text-text-muted truncate">{line}</div>
          ))}
        </div>
      )}
      {state.kind === "failed" && (
        <div className="flex items-start gap-2 text-red-300">
          <span className="flex-1">{state.message}</span>
          <button type="button" onClick={() => setDismissed(state.jobId)} aria-label="Dismiss">×</button>
        </div>
      )}
      {state.kind === "done" && (
        <div className="flex items-start gap-2 text-emerald-300">
          <span className="flex-1">{state.message}</span>
          <button type="button" onClick={() => setDismissed(state.jobId)} aria-label="Dismiss" title="Dismiss this message">×</button>
        </div>
      )}
    </div>
  );
}
