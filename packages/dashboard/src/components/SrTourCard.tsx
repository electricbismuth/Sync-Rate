import { useEffect } from "react";
import { useSyncRateStore } from "../syncRateStore";
import { btn, btnAccent } from "./SrTraceBits";

/** Floating Guided Tour card: Back / Next jump to each step's spot on the Code Map. */
export default function SrTourCard() {
  const play = useSyncRateStore((s) => s.tourPlay);
  const graph = useSyncRateStore((s) => s.graph);
  const tourGo = useSyncRateStore((s) => s.tourGo);
  const endTour = useSyncRateStore((s) => s.endTour);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const setView = useSyncRateStore((s) => s.setView);
  const selectNode = useSyncRateStore((s) => s.selectNode);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const step = play?.steps[play.index];

  useEffect(() => {
    if (!step) return;
    const target = step.nodeIds.find((id) => graph?.nodes.some((n) => n.id === id));
    if (target) {
      focusItem("code-map", target);
    } else {
      setView("code-map");
      selectNode(null);
      showSummary(true);
    }
  }, [play?.index, step]);

  useEffect(() => {
    if (!play) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowRight") tourGo(play.index + 1);
      else if (e.key === "ArrowLeft") tourGo(play.index - 1);
      else if (e.key === "Escape") endTour();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [play]);

  if (!play || !step) return null;
  const last = play.index === play.steps.length - 1;
  const nodes = step.nodeIds.map((id) => graph?.nodes.find((n) => n.id === id)).filter((n) => n != null);

  return (
    <div className="sr-hud fixed bottom-4 left-4 z-40 w-[360px] max-w-[calc(100vw-2rem)] glass rounded-xl shadow-2xl p-4 space-y-2" role="dialog" aria-label="Guided tour" data-testid="tour-card">
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-text-muted">
        <span className="text-accent font-semibold">Guided tour</span>
        <span>Step {play.index + 1} of {play.steps.length}</span>
        <span className="flex-1" />
        <span>{play.source === "agent" ? "Written by the agent" : "Built-in tour"}</span>
      </div>
      <h3 className="font-heading text-base font-semibold text-text-primary">{step.title}</h3>
      <p className="text-xs text-text-secondary leading-relaxed">{step.description}</p>
      {step.languageLesson && (
        <p className="text-[11px] rounded-lg border border-accent/30 bg-accent/5 px-2 py-1.5 text-text-secondary">
          <span className="font-semibold text-accent">Coding idea: </span>{step.languageLesson}
        </p>
      )}
      {nodes.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {nodes.map((n) => (
            <button key={n.id} type="button" className="rounded-full border border-border-subtle px-2 py-0.5 text-[10px] text-text-secondary hover:text-accent hover:border-accent/50" onClick={() => focusItem("code-map", n.id)}>
              {n.name}
            </button>
          ))}
        </div>
      )}
      <div className="h-1 rounded-full bg-elevated overflow-hidden">
        <div className="h-full bg-accent transition-all" style={{ width: `${((play.index + 1) / play.steps.length) * 100}%` }} />
      </div>
      <div className="flex items-center gap-2 pt-1">
        <button type="button" className={btn} onClick={endTour} data-testid="tour-end">End tour</button>
        <span className="flex-1" />
        <button type="button" className={btn} disabled={play.index === 0} onClick={() => tourGo(play.index - 1)} data-testid="tour-back">Back</button>
        <button type="button" className={btnAccent} onClick={() => (last ? endTour() : tourGo(play.index + 1))} data-testid="tour-next">
          {last ? "Finish" : "Next"}
        </button>
      </div>
    </div>
  );
}
