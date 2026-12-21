import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { generationSwatch } from "../lib/srMapStyle";
import { markClass, OP_TEXT, OP_TEXT_CLASS, type ChangeMark } from "../lib/srMarks";
import { FocusNodeButton } from "./SrMapControls";
import { ExpandToggle } from "./SrTraceBits";

export interface SrCustomNodeData extends Record<string, unknown> {
  label: string;
  summary?: string;
  /** Small mono line under the card (e.g. lineage file:line). */
  footer?: string;
  kind?: string;
  selected?: boolean;
  /** Group nodes (domain, file, class) show a +/− button with the hidden child count. */
  childCount?: number;
  expanded?: boolean;
  onToggle?: () => void;
  group?: boolean;
  mark?: ChangeMark;
  /** Lineage: a shared value the walk stopped at. */
  boundary?: boolean;
  dim?: boolean;
  /** Map layout; top-down maps connect top to bottom. */
  layout?: string;
  focused?: boolean;
  onFocus?: () => void;
  /** Set on dendrogram and alluvial maps. */
  generation?: number;
  angle?: number;
  linked?: boolean;
}

const handleClass = "!h-2.5 !w-2.5 !bg-accent !border-2 !border-panel";

function SrCustomNodeInner({ data }: NodeProps) {
  const d = data as SrCustomNodeData;
  const tinted = (d.layout === "dendrogram" || d.layout === "alluvial") && typeof d.generation === "number";
  const swatch = tinted ? generationSwatch(d.generation as number) : null;
  const base = d.selected
    ? "border-accent bg-accent/15"
    : d.boundary
      ? "border-dashed border-amber-300/70 bg-amber-300/5"
      : d.group
        ? "border-accent/40 bg-panel"
        : "border-border-subtle bg-surface";
  const topDown = d.layout === "top-down";
  const marked = Boolean(d.mark);
  return (
    <div
      className={`sr-node relative ${d.group ? "min-w-[180px] max-w-[240px]" : "min-w-[140px] max-w-[200px]"} rounded-xl border px-3 py-2 shadow-sm ${base} ${markClass(d.mark)} ${d.dim ? "opacity-30" : ""} ${d.linked && !swatch ? "ring-2 ring-accent" : ""}`}
      style={
        swatch
          ? {
              // Keep proposed/accepted change borders visible over generation tints.
              borderColor: marked ? undefined : d.selected || d.linked ? "#e8eef8" : swatch.border,
              background: d.selected ? swatch.strong : swatch.bg,
              boxShadow: d.linked && !marked ? `0 0 0 2px ${swatch.border}` : undefined,
            }
          : undefined
      }
      title={d.mark?.note || undefined}
    >
      {/* Fixed mid-side anchors: every inbound link meets here, every outbound leaves from the opposite side. */}
      <Handle id="in" type="target" position={topDown ? Position.Top : Position.Left} className={handleClass} />
      <Handle id="out" type="source" position={topDown ? Position.Bottom : Position.Right} className={handleClass} />
      <div className="flex items-center gap-1.5">
        <div className="text-[10px] uppercase tracking-wide text-text-muted flex-1 truncate">
          {d.kind ?? "node"}
          {d.mark && <span className={`ml-1.5 normal-case ${OP_TEXT_CLASS[d.mark.op]}`}>{d.mark.proposed ? "proposed " : ""}{OP_TEXT[d.mark.op].toLowerCase()}</span>}
        </div>
        {d.onFocus && <FocusNodeButton active={Boolean(d.focused)} linking={Boolean(d.selected)} onFocus={d.onFocus} />}
        {d.onToggle && (d.childCount ?? 0) > 0 && (
          <ExpandToggle expanded={Boolean(d.expanded)} onToggle={d.onToggle} count={d.childCount} label={d.label} />
        )}
      </div>
      <div className={`${d.group ? "text-[15px] font-semibold" : "text-sm font-medium"} truncate ${d.mark?.op === "remove" ? "line-through" : ""}`}>{d.label}</div>
      {d.summary ? <div className="text-[11px] text-text-secondary line-clamp-2 mt-0.5">{d.summary}</div> : null}
      {d.footer ? <div className="text-[10px] font-mono text-text-muted truncate mt-1">{d.footer}</div> : null}
    </div>
  );
}

export default memo(SrCustomNodeInner);
