import { useEffect } from "react";
import { OP_TEXT, OP_TEXT_CLASS } from "../lib/srMarks";
import { resolveTrackedChanges, useSyncRateStore } from "../syncRateStore";
import { VIEW_LABEL } from "./SrBuildPanel";
import { btn, btnAccent } from "./SrTraceBits";

/** Step-by-step tour of proposed changes: zooms to each one with a short summary and Accept / Reject. */
export default function SrWalkthrough() {
  const walk = useSyncRateStore((s) => s.walkthrough);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const setWalkthrough = useSyncRateStore((s) => s.setWalkthrough);
  const focusItem = useSyncRateStore((s) => s.focusItem);

  const live = walk ? walk.ids.filter((id) => changes.some((c) => c.id === id && c.status === "proposed")) : [];
  const index = walk ? Math.min(walk.index, Math.max(0, live.length - 1)) : 0;
  const change = live.length ? changes.find((c) => c.id === live[index]) : undefined;

  useEffect(() => {
    if (change) focusItem(change.view, change.nodeId);
  }, [change?.id]);

  useEffect(() => {
    if (walk && !live.length) setWalkthrough(null);
  }, [walk, live.length]);

  if (!walk || !change) return null;

  const go = (next: number) => setWalkthrough({ ids: live, index: Math.max(0, Math.min(live.length - 1, next)) });
  const decide = async (action: "accept" | "reject") => {
    const rest = live.filter((id) => id !== change.id);
    await resolveTrackedChanges([change.id], action);
    setWalkthrough(rest.length ? { ids: rest, index: Math.min(index, rest.length - 1) } : null);
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(560px,92vw)] rounded-xl border border-accent/40 bg-panel shadow-2xl p-4 space-y-2" data-testid="walkthrough">
      <div className="flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide text-text-muted">Walkthrough {index + 1} of {live.length}</span>
        <span className="flex-1" />
        <button type="button" className="text-xs text-text-muted hover:text-text-primary" onClick={() => setWalkthrough(null)}>Close</button>
      </div>
      <div className="flex items-baseline gap-2">
        <span className={`text-xs font-semibold uppercase ${OP_TEXT_CLASS[change.op]}`}>{OP_TEXT[change.op]}</span>
        <span className="text-[11px] text-text-muted">{VIEW_LABEL[change.view]}</span>
        <h3 className="font-heading font-semibold truncate">{change.label}</h3>
      </div>
      <p className="text-sm text-text-secondary">{change.note || "No note from the agent."}</p>
      {change.op === "modify" && change.field && (
        <p className="text-[11px] text-text-muted">
          {change.field} becomes: <span className="text-text-secondary">{typeof change.after === "string" ? change.after : JSON.stringify(change.after)}</span>
        </p>
      )}
      <div className="flex items-center gap-2 pt-1">
        <button type="button" className={btn} disabled={index === 0} onClick={() => go(index - 1)}>Back</button>
        <button type="button" className={btn} disabled={index >= live.length - 1} onClick={() => go(index + 1)}>Next</button>
        <span className="flex-1" />
        <button type="button" className={btn} onClick={() => void decide("reject")}>Reject</button>
        <button type="button" className={btnAccent} onClick={() => void decide("accept")}>Accept</button>
      </div>
    </div>
  );
}
