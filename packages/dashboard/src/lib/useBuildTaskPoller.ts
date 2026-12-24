import { useEffect } from "react";
import { refreshChanges, refreshGraphs, resolveTrackedChanges, useSyncRateStore } from "../syncRateStore";
import { buildCode, fetchBuildTask } from "./syncRateApi";

const POLL_MS = 1500;

/** Polls the running build task (propose or build code) and reloads maps and changes when it ends. */
export function useBuildTaskPoller(): void {
  const taskId = useSyncRateStore((s) => s.buildTask?.id ?? null);

  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;
    let sawRunning = useSyncRateStore.getState().buildTask?.status === "running";
    let handled = false;

    const tick = async () => {
      const start = useSyncRateStore.getState().buildTask;
      if (!start || start.id !== taskId) return;
      try {
        const task = start.status === "running" ? await fetchBuildTask(taskId) : start;
        if (cancelled) return;
        const store = useSyncRateStore.getState();
        // Think-and-build may already have swapped in the follow-up code task.
        if (store.buildTask?.id !== taskId) return;
        // Ignore a late "still running" reply after this task already finished.
        if (store.buildTask.status !== "running" && task.status === "running") return;
        if (task.status === "running") sawRunning = true;
        store.setBuildTask(task);
        if (task.status === "running") return;
        if (!sawRunning || handled) return;
        handled = true;
        if (!store.session) return;
        await refreshChanges(store.session.projectPath);
        await refreshGraphs(store.session.projectId, store.session.projectPath);
        if (cancelled) return;
        if (task.kind === "propose" && task.status === "done" && task.changeIds.length) {
          const latest = useSyncRateStore.getState();
          if (latest.buildAfterPropose && latest.session) {
            latest.setBuildAfterPropose(false);
            latest.setStatus("Proposal ready. Accepting and building the code…");
            await resolveTrackedChanges(task.changeIds, "accept");
            const next = await buildCode({ path: latest.session.projectPath, ids: task.changeIds });
            // Always attach the code task. The propose poller stops when status
            // becomes done, which used to cancel this handoff and leave the UI
            // stuck on "Building code" after the agent had already finished.
            useSyncRateStore.getState().setBuildTask(next);
            return;
          }
          latest.setAgentMode("build");
          // Stay in the side pane when propose was started from a map view.
          const paneViews = new Set(["code-map", "flows", "architecture", "feature-trace", "ui"]);
          if (paneViews.has(latest.view)) {
            latest.setSidePaneTab("agent");
          } else if (latest.view !== "agent") {
            latest.setView("agent");
          }
          latest.setStatus(
            `${task.message ?? "Changes proposed"}. Review the Proposed list (and dashed green nodes on the maps), Accept what you like, then Build code.`,
          );
        } else if (task.kind === "propose" && task.status === "failed") {
          store.setError(task.error ?? "The agent did not propose usable map changes.");
        } else if (task.kind === "code") {
          if (task.status === "done") store.setStatus(task.message ?? "Build done");
          else if (task.status === "failed") store.setError(task.error ?? "The agent stopped before finishing the code update.");
          else if (task.status === "stopped") store.setStatus("Build stopped");
        }
      } catch (err) {
        if (cancelled) return;
        const store = useSyncRateStore.getState();
        store.setBuildAfterPropose(false);
        const message = err instanceof Error ? err.message : String(err);
        store.setError(message);
        if (store.buildTask?.id === taskId && store.buildTask.status === "running") {
          store.setBuildTask({
            ...store.buildTask,
            status: "failed",
            error: message,
            endedAt: new Date().toISOString(),
          });
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [taskId]);
}
