import { useEffect, useRef, useState } from "react";
import { saveProjectSnapshot, startSyncJob } from "../lib/syncRateApi";
import { builtInTour } from "../lib/srTour";
import { useSyncRateStore, type ViewMode } from "../syncRateStore";

const PANE_VIEWS: ViewMode[] = ["code-map", "flows", "architecture", "feature-trace"];

/** Project name next to "Sync Rate", with a menu for save, summary, tour, and close. */
export default function SrProjectMenu() {
  const session = useSyncRateStore((s) => s.session);
  const graph = useSyncRateStore((s) => s.graph);
  const domainGraph = useSyncRateStore((s) => s.domainGraph);
  const agentTour = useSyncRateStore((s) => s.agentTour);
  const view = useSyncRateStore((s) => s.view);
  const syncRunning = useSyncRateStore((s) => s.syncJob?.status === "running");
  const setView = useSyncRateStore((s) => s.setView);
  const setSession = useSyncRateStore((s) => s.setSession);
  const setStatus = useSyncRateStore((s) => s.setStatus);
  const setError = useSyncRateStore((s) => s.setError);
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const startTour = useSyncRateStore((s) => s.startTour);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!session) return null;
  const name = graph?.project.name || session.projectPath.split("/").filter(Boolean).pop() || session.projectPath;

  const run = (action: () => void | Promise<void>) => () => {
    setOpen(false);
    void Promise.resolve(action()).catch((err) => setError(err instanceof Error ? err.message : String(err)));
  };

  const save = async () => {
    setBusy(true);
    try {
      const snap = await saveProjectSnapshot(session.projectPath);
      setStatus(`Saved a backup copy of ${snap.files.length} map files in .sync-rate/snapshots/${snap.name}`);
    } finally {
      setBusy(false);
    }
  };

  const summary = () => {
    if (!PANE_VIEWS.includes(view)) setView("code-map");
    showSummary(true);
  };

  const tour = () => {
    const steps = agentTour.length ? agentTour : builtInTour(graph, domainGraph);
    if (!steps.length) throw new Error("There is nothing to tour yet. Run Sync up first.");
    startTour(steps, agentTour.length ? "agent" : "built-in");
  };

  const regenerate = async () => {
    setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["tour"] }));
    setStatus("The agent is writing a new guided tour. Watch it in Sync up; Start Guided Tour will use it when it is done.");
  };

  const items: Array<{ id: string; label: string; hint: string; action: () => void; disabled?: boolean; danger?: boolean }> = [
    { id: "save", label: "Save project", hint: "Keep a dated backup copy of the maps", action: run(save), disabled: busy },
    { id: "summary", label: "Project Summary", hint: "What this project is and what each map found", action: run(summary) },
    { id: "tour", label: "Start Guided Tour", hint: agentTour.length ? "Tour written by the agent" : "Built-in tour, made from the code", action: run(tour), disabled: !graph },
    { id: "regen", label: "Regenerate Guided Tour", hint: syncRunning ? "Wait for the running sync to finish" : "Ask the agent to write a new tour", action: run(regenerate), disabled: syncRunning },
    { id: "close", label: "Close Project", hint: "Go back to the start screen", action: run(() => setSession(null)), danger: true },
  ];

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm max-w-[260px] ${open ? "bg-elevated" : "hover:bg-elevated"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={session.projectPath}
        data-testid="project-menu"
      >
        <span className="text-text-muted">/</span>
        <span className="font-semibold text-text-primary truncate" data-testid="project-name">{name}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className={`text-text-muted shrink-0 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M3 4.5 6 7.5 9 4.5" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full mt-1 z-50 w-72 rounded-xl border border-border-subtle bg-panel shadow-2xl p-1">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={item.action}
              data-testid={`project-menu-${item.id}`}
              className={`w-full text-left rounded-lg px-3 py-2 hover:bg-elevated disabled:opacity-40 disabled:hover:bg-transparent ${item.id === "close" ? "border-t border-border-subtle mt-1 rounded-t-none" : ""}`}
            >
              <div className={`text-sm ${item.danger ? "text-rose-300" : "text-text-primary"}`}>{item.label}</div>
              <div className="text-[11px] text-text-muted">{item.hint}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
