import { useState } from "react";
import { buildTraceAskContext } from "../lib/srTrace";
import { useSyncRateStore } from "../syncRateStore";
import { btn } from "./SrTraceBits";

/**
 * "Ask agent about this…": builds context for the selected features / touchpoints (traces,
 * files, lines) plus a question, and hands it to the Ask chat (SrAskChat) through seedAsk.
 * Nothing is sent until the person presses Send in the chat.
 */
export default function SrTraceAskDialog() {
  const ids = useSyncRateStore((s) => s.traceAskIds);
  const doc = useSyncRateStore((s) => s.featureTrace);
  const close = useSyncRateStore((s) => s.openTraceAsk);
  const seedAsk = useSyncRateStore((s) => s.seedAsk);
  const [task, setTask] = useState("");
  if (!ids || !doc) return null;
  const context = buildTraceAskContext(doc, ids, task);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onMouseDown={() => close(null)}>
      <div data-testid="ft-ask-dialog" className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl border border-border-medium bg-surface shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-border-subtle flex items-center gap-2">
          <h2 className="font-heading text-base text-text-primary">Ask the agent about {ids.length} selected item{ids.length === 1 ? "" : "s"}</h2>
          <button type="button" className="ml-auto text-text-muted hover:text-text-primary" onClick={() => close(null)} aria-label="Close">×</button>
        </div>
        <div className="p-4 space-y-3 overflow-auto">
          <label className="block text-xs text-text-secondary">
            What do you want to know?
            <textarea
              data-testid="ft-ask-task"
              autoFocus
              value={task}
              onChange={(e) => setTask(e.target.value)}
              rows={3}
              placeholder="e.g. What happens after the person presses Open existing?"
              className="mt-1 w-full rounded-md border border-border-subtle bg-elevated px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:border-accent/60"
            />
          </label>
          <div>
            <div className="text-xs text-text-secondary mb-1">Context sent with it (features, trace steps, files and lines):</div>
            <pre data-testid="ft-ask-context" className="max-h-[42vh] overflow-auto rounded-md border border-border-subtle bg-root/60 p-2 text-[11px] leading-snug text-text-secondary whitespace-pre-wrap">{context}</pre>
          </div>
        </div>
        <div className="px-4 py-3 border-t border-border-subtle flex items-center gap-2">
          <span className="text-[11px] text-text-muted">Opens the Ask chat with this text in the message box. Nothing is sent until you press Send there.</span>
          <button type="button" className={`${btn} ml-auto`} onClick={() => void navigator.clipboard?.writeText(context)}>Copy</button>
          <button
            type="button"
            data-testid="ft-ask-send"
            className="px-3 py-1.5 text-xs rounded-md bg-accent/20 text-accent border border-accent/40 hover:bg-accent/30"
            onClick={() => {
              seedAsk(context);
              close(null);
            }}
          >
            Open in Ask chat
          </button>
        </div>
      </div>
    </div>
  );
}
