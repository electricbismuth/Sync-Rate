/** Small shared pieces of the Feature Trace view and its side pane */
import { memo } from "react";
import type { TraceDirection } from "../lib/srTrace";
import { confidenceOf, kindMark } from "../lib/srTrace";

export function KindBadge({ kind, subKind, compact = false }: { kind: string; subKind?: string; compact?: boolean }) {
  const mark = kindMark(kind);
  return (
    <span
      data-testid={`ft-kind-${kind}`}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] shrink-0 ${mark.chip}`}
      title={mark.label}
    >
      <span aria-hidden="true">{mark.glyph}</span>
      {!compact && <span>{subKind || kind}</span>}
    </span>
  );
}

const DIRECTION_TEXT: Record<TraceDirection, string> = { input: "→ in", output: "← out", both: "⇄ both" };

/** Which way a touchpoint works. Draws nothing when the data has no direction. */
export function DirectionMark({ direction }: { direction: TraceDirection | null }) {
  if (!direction) return null;
  return (
    <span data-testid="ft-direction" className="text-[10px] font-mono text-text-muted shrink-0" title={`Direction: ${direction}`}>
      {DIRECTION_TEXT[direction]}
    </span>
  );
}

/** Green / amber / red dot. Draws nothing when the data has no confidence. */
export function ConfidenceDot({ confidence }: { confidence: string | undefined }) {
  const level = confidenceOf(confidence);
  if (!level) return null;
  const cls = level === "high" ? "bg-emerald-400" : level === "medium" ? "bg-amber-300" : "bg-rose-400";
  return <span data-testid="ft-confidence" className={`inline-block w-2 h-2 rounded-full shrink-0 ${cls}`} title={`Confidence: ${level}`} />;
}

/** Small +/− button that opens or closes what is inside a card. */
function ExpandToggleBase({
  expanded,
  onToggle,
  count,
  label,
  testId,
}: {
  expanded: boolean;
  onToggle: () => void;
  count?: number;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={expanded}
      aria-label={`${expanded ? "Collapse" : "Expand"} ${label}`}
      title={`${expanded ? "Collapse" : "Expand"} ${label}${count ? ` (${count})` : ""}`}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      className={`shrink-0 inline-flex items-center gap-1 h-5 min-w-5 px-1 rounded border text-[11px] font-mono leading-none transition-colors ${
        expanded
          ? "border-accent/60 bg-accent/15 text-accent hover:bg-accent/25"
          : "border-border-subtle bg-elevated text-text-secondary hover:text-accent hover:border-accent/50"
      }`}
    >
      <span className="text-[13px] leading-none">{expanded ? "−" : "+"}</span>
      {count != null && count > 0 && <span className="text-[9px] opacity-80">{count}</span>}
    </button>
  );
}
export const ExpandToggle = memo(ExpandToggleBase);

export const btn =
  "sr-btn px-2.5 py-1 text-xs rounded-md border border-border-subtle bg-elevated text-text-secondary hover:text-text-primary hover:border-accent/40 disabled:opacity-40";
export const btnAccent =
  "sr-btn sr-btn-accent px-2.5 py-1 text-xs rounded-md bg-accent/20 text-accent border border-accent/40 hover:bg-accent/30 disabled:opacity-40";
