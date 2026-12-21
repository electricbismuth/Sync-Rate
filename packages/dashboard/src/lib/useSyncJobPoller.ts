import { useEffect, useRef } from "react";
import { refreshGraphs, useSyncRateStore } from "../syncRateStore";
import { fetchSyncJob } from "./syncRateApi";

const POLL_MS = 1500;

/** Polls the active Sync up job and reloads graphs whenever a phase publishes one. */
export function useSyncJobPoller(): void {
  const jobId = useSyncRateStore((s) => s.syncJob?.id ?? null);
  const running = useSyncRateStore((s) => s.syncJob?.status === "running");
  const seenKinds = useRef<string>("");

  useEffect(() => {
    if (!jobId || !running) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const job = await fetchSyncJob(jobId);
        if (cancelled) return;
        const store = useSyncRateStore.getState();
        store.setSyncJob(job);
        const doneCount = job.phases.filter((p) => p.status === "done").length;
        const key = `${job.updatedKinds.join(",")}|${doneCount}`;
        if (key !== seenKinds.current) {
          seenKinds.current = key;
          if (store.session?.projectId === job.projectId) await refreshGraphs(job.projectId);
        }
      } catch (err) {
        if (cancelled) return;
        // Sidecar restarts drop in-memory jobs; clear the stale "running" flag
        // so Sync / Find GUI pages buttons are clickable again.
        const store = useSyncRateStore.getState();
        store.setSyncJob(null);
        store.setError(err instanceof Error ? err.message : String(err));
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [jobId, running]);
}
