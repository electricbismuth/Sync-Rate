import { useEffect } from "react";
import type { BuildTaskInfo } from "../lib/syncRateApi";
import { warmKokoro } from "../lib/srKokoro";
import { useSyncRateStore } from "../syncRateStore";
import SrAgentAudioBar from "./SrAgentAudioBar";
import SrAskChat from "./SrAskChat";
import SrBuildPanel from "./SrBuildPanel";

function buildStatusCopy(task: BuildTaskInfo): { label: string; detail: string } {
  if (task.status === "running") {
    if (task.kind === "propose") {
      return { label: "Building proposal", detail: "The agent is planning map changes…" };
    }
    return { label: "Building code", detail: "The agent is updating the project…" };
  }
  if (task.status === "done") {
    if (task.kind === "propose") {
      return {
        label: "Proposal ready",
        detail: task.message || (task.changeIds.length ? `${task.changeIds.length} change(s) to review` : "Finished"),
      };
    }
    return { label: "Build done", detail: task.message || "Code update finished" };
  }
  if (task.status === "failed") {
    return { label: "Build failed", detail: task.error || "Something went wrong" };
  }
  return { label: "Build stopped", detail: task.message || "Stopped before finishing" };
}

/** Clear a finished build banner when the user starts using Ask/Build again. */
function dismissFinishedBuildStatus(): void {
  const { buildTask, setBuildTask } = useSyncRateStore.getState();
  if (buildTask && buildTask.status !== "running") setBuildTask(null);
}

/** Banner at the top of Agent (full page and side pane) while a build runs or after it ends. */
function SrAgentBuildStatus() {
  const task = useSyncRateStore((s) => s.buildTask);

  if (!task) return null;

  const { label, detail } = buildStatusCopy(task);
  const running = task.status === "running";
  const failed = task.status === "failed";
  const done = task.status === "done";

  return (
    <div
      className={`shrink-0 flex items-start gap-2 px-4 py-2 border-b text-xs ${
        running
          ? "border-accent/40 bg-accent/10 text-accent"
          : failed
            ? "border-rose-400/40 bg-rose-400/10 text-rose-200"
            : done
              ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
              : "border-border-subtle bg-elevated text-text-secondary"
      }`}
      data-testid="agent-build-status"
      role="status"
      aria-live="polite"
    >
      {running ? (
        <span className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-accent animate-pulse" aria-hidden />
      ) : done ? (
        <span className="mt-0.5 shrink-0 font-semibold text-emerald-300" aria-hidden>
          ✓
        </span>
      ) : failed ? (
        <span className="mt-0.5 shrink-0 font-semibold text-rose-300" aria-hidden>
          !
        </span>
      ) : (
        <span className="mt-0.5 shrink-0 text-text-muted" aria-hidden>
          ■
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="font-semibold">
          {label}
          <span className="ml-1.5 font-normal opacity-80">{task.kind === "propose" ? "Propose" : "Code"}</span>
        </div>
        <p className={`truncate ${running ? "animate-pulse" : ""}`}>{detail}</p>
      </div>
      {!running && (
        <button
          type="button"
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide opacity-80 hover:opacity-100 hover:bg-black/10"
          onClick={() => dismissFinishedBuildStatus()}
          aria-label="Dismiss build status"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

/** Agent tab: Ask (read-only chat) or Build (plan changes on the maps, then update the code). */
export default function SrAgentPanel() {
  const mode = useSyncRateStore((s) => s.agentMode);
  const setMode = useSyncRateStore((s) => s.setAgentMode);
  const engine = useSyncRateStore((s) => s.agentAudio.engine);
  const device = useSyncRateStore((s) => s.agentAudio.device);

  // Prefetch Kokoro as soon as the Agent pane opens when that engine is selected.
  useEffect(() => {
    if (engine === "kokoro") warmKokoro(device);
  }, [engine, device]);

  return (
    <div className="h-full flex flex-col min-h-0">
      <SrAgentBuildStatus />
      <div
        className="shrink-0 space-y-2 px-4 pt-3 pb-1 border-b border-border-subtle"
        onPointerDown={dismissFinishedBuildStatus}
        onKeyDown={dismissFinishedBuildStatus}
      >
        <div className="flex items-center gap-1">
          {(["ask", "build"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                dismissFinishedBuildStatus();
                setMode(m);
              }}
              data-testid={`agent-mode-${m}`}
              className={`sr-btn rounded-lg px-3 py-1 text-xs ${
                mode === m
                  ? "sr-choice-on sr-btn-accent border-accent bg-accent/20 text-accent ring-2 ring-accent/40"
                  : "border border-transparent text-text-secondary hover:bg-elevated"
              }`}
              aria-pressed={mode === m}
            >
              {m === "ask" ? "Ask" : "Build"}
            </button>
          ))}
        </div>
        <SrAgentAudioBar />
      </div>
      <div
        className="flex-1 min-h-0"
        onPointerDown={dismissFinishedBuildStatus}
        onKeyDown={dismissFinishedBuildStatus}
      >
        {mode === "ask" ? <SrAskChat /> : <SrBuildPanel />}
      </div>
    </div>
  );
}
