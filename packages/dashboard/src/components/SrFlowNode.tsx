import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { generationSwatch } from "../lib/srMapStyle";
import { markClass, OP_TEXT, OP_TEXT_CLASS, type ChangeMark } from "../lib/srMarks";
import { FocusNodeButton } from "./SrMapControls";
import { ExpandToggle } from "./SrTraceBits";

export interface SrFlowNodeData extends Record<string, unknown> {
  label: string;
  summary?: string;
  kind?: string;
  childCount?: number;
  expanded?: boolean;
  onToggle?: () => void;
  mark?: ChangeMark;
  order?: number;
  /** Map layout; top-down maps connect top to bottom. */
  layout?: string;
  focused?: boolean;
  onFocus?: () => void;
  generation?: number;
  angle?: number;
  linked?: boolean;
  dim?: boolean;
  selected?: boolean;
}

const handleClass = "!h-2.5 !w-2.5 !bg-accent !border-2 !border-panel";

function SrFlowNodeInner({ data, selected }: NodeProps) {
  const d = data as SrFlowNodeData;
  const tinted = (d.layout === "dendrogram" || d.layout === "alluvial") && typeof d.generation === "number";
  const swatch = tinted ? generationSwatch(d.generation as number) : null;
  const tone =
    d.kind === "domain" ? "border-coral/40 bg-[#ff6b4a22]" :
    d.kind === "flow" ? "border-accent/40 bg-accent/10" :
    "border-border-subtle bg-surface";
  const topDown = d.layout === "top-down";
  const picked = selected || d.selected;
  const marked = Boolean(d.mark);
  return (
    <div
      className={`sr-node relative min-w-[150px] max-w-[220px] rounded-xl border px-3 py-2 ${swatch ? "" : tone} ${picked || (d.linked && !swatch) ? "ring-2 ring-accent" : ""} ${markClass(d.mark)} ${d.dim ? "opacity-30" : ""}`}
      style={
        swatch
          ? {
              borderColor: marked ? undefined : picked || d.linked ? "#e8eef8" : swatch.border,
              background: picked ? swatch.strong : swatch.bg,
              boxShadow: d.linked && !marked ? `0 0 0 2px ${swatch.border}` : undefined,
            }
          : undefined
      }
      title={d.mark?.note || undefined}
    >
      <Handle id="in" type="target" position={topDown ? Position.Top : Position.Left} className={handleClass} />
      <Handle id="out" type="source" position={topDown ? Position.Bottom : Position.Right} className={handleClass} />
      <div className="flex items-center gap-1.5">
        <div className="text-[10px] uppercase tracking-wide text-text-muted flex-1 truncate">
          {d.order ? `step ${d.order}` : d.kind}
          {d.mark && <span className={`ml-1.5 normal-case ${OP_TEXT_CLASS[d.mark.op]}`}>{d.mark.proposed ? "proposed " : ""}{OP_TEXT[d.mark.op].toLowerCase()}</span>}
        </div>
        {d.onFocus && <FocusNodeButton active={Boolean(d.focused)} linking={Boolean(picked)} onFocus={d.onFocus} />}
        {d.onToggle && (d.childCount ?? 0) > 0 && (
          <ExpandToggle expanded={Boolean(d.expanded)} onToggle={d.onToggle} count={d.childCount} label={d.label} />
        )}
      </div>
      <div className={`text-sm font-medium ${d.mark?.op === "remove" ? "line-through" : ""}`}>{d.label}</div>
      {d.summary ? <div className="text-[11px] text-text-secondary mt-1 line-clamp-3">{d.summary}</div> : null}
    </div>
  );
}

export default memo(SrFlowNodeInner);
