import { useEffect } from "react";
import { refreshChanges, refreshGraphs, resolveTrackedChanges, useSyncRateStore } from "../syncRateStore";
import { buildCode, fetchBuildTask } from "./syncRateApi";

const POLL_MS = 1500;

/** Polls the running build task (propose or build code) and reloads maps and changes when it ends. */
export function useBuildTaskPoller(): void {
  const taskId = useSyncRateStore((s) => s.buildTask?.id ?? null);
  const running = useSyncRateStore((s) => s.buildTask?.status === "running");

  useEffect(() => {
    if (!taskId || !running) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const task = await fetchBuildTask(taskId);
        if (cancelled) return;
        const store = useSyncRateStore.getState();
        store.setBuildTask(task);
        if (task.status !== "running" && store.session) {
          await refreshChanges(store.session.projectPath);
          await refreshGraphs(store.session.projectId, store.session.projectPath);
          if (task.kind === "propose" && task.status === "done" && task.changeIds.length) {
            if (store.buildAfterPropose) {
              store.setBuildAfterPropose(false);
              store.setStatus("Proposal ready. Accepting and building the code…");
              await resolveTrackedChanges(task.changeIds, "accept");
              const next = await buildCode({ path: store.session.projectPath, ids: task.changeIds });
              if (!cancelled) store.setBuildTask(next);
              return;
            }
            store.setAgentMode("build");
            // Stay in the side pane when propose was started from a map view.
            const paneViews = new Set(["code-map", "flows", "architecture", "feature-trace", "ui"]);
            if (paneViews.has(store.view)) {
              store.setSidePaneTab("agent");
            } else if (store.view !== "agent") {
              store.setView("agent");
            }
            store.setStatus(
              `${task.message ?? "Changes proposed"}. Review the Proposed list (and dashed green nodes on the maps), Accept what you like, then Build code.`,
            );
          } else if (task.kind === "propose" && task.status === "failed") {
            store.setError(task.error ?? "The agent did not propose usable map changes.");
          }
        }
      } catch (err) {
        if (!cancelled) {
          useSyncRateStore.getState().setBuildAfterPropose(false);
          useSyncRateStore.getState().setError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [taskId, running]);
}
