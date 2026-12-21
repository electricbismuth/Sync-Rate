import type { SyncJobInfo } from "./syncRateApi";

export type TraceSyncState =
  | { kind: "idle" }
  | { kind: "running"; jobId: string; phase: string; phaseLabel: string; startedAt: number | null; lines: string[] }
  | { kind: "done"; jobId: string; message: string }
  | { kind: "failed"; jobId: string; message: string };

/** What the Feature Trace status bar shows for the current Sync up job (null job → idle). */
export function traceSyncState(job: SyncJobInfo | null): TraceSyncState {
  if (!job) return { kind: "idle" };
  const trace = job.phases.find((p) => p.id === "feature-trace");
  if (job.status === "running") {
    const active = job.phases.find((p) => p.status === "running") ?? trace;
    const started = active?.startedAt ? Date.parse(active.startedAt) : Date.parse(job.createdAt);
    const lines = job.log
      .filter((l) => !trace || l.phase === "feature-trace" || l.phase === active?.id)
      .slice(-3)
      .map((l) => l.text);
    return {
      kind: "running",
      jobId: job.id,
      phase: active?.id ?? "feature-trace",
      phaseLabel: active?.label ?? "",
      startedAt: Number.isFinite(started) ? started : null,
      lines,
    };
  }
  // Ended: only report it when the job touched the Feature Trace.
  if (!trace || trace.status === "pending" || trace.status === "skipped") return { kind: "idle" };
  if (job.status === "failed" || trace.status === "failed") {
    return { kind: "failed", jobId: job.id, message: job.error || trace.message || "The Feature Trace did not finish." };
  }
  if (job.status === "stopped") return { kind: "failed", jobId: job.id, message: "Stopped. The Feature Trace was not updated." };
  return { kind: "done", jobId: job.id, message: trace.message || "Feature Trace updated." };
}
