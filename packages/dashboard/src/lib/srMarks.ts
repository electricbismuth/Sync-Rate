/** Change highlight colors shared by every map: green add, red remove, orange modify. */
import type { ChangeOp, ChangeRecord } from "@sync-rate/schema/changes";

export interface ChangeMark {
  op: ChangeOp;
  proposed: boolean;
  note: string;
}

export function toMark(change: ChangeRecord | undefined): ChangeMark | undefined {
  return change ? { op: change.op, proposed: change.status === "proposed", note: change.note } : undefined;
}

const OP_CLASS: Record<ChangeOp, string> = {
  add: "!border-emerald-400 !bg-emerald-400/10",
  remove: "!border-rose-400 !bg-rose-400/10",
  modify: "!border-amber-400 !bg-amber-400/10",
};

/** Proposed adds get a thicker dashed lime outline so they stand out on Flows / Code Map (and under graphic themes). */
const PROPOSED_ADD =
  "sr-mark-proposed-add !border-[3px] !border-dashed !border-lime-300 !bg-lime-400/15 shadow-[0_0_0_2px_rgba(163,230,53,0.55)]";

export function markClass(mark: ChangeMark | undefined): string {
  if (!mark) return "";
  const state = mark.proposed ? "sr-mark-proposed" : "sr-mark-accepted";
  if (mark.op === "add" && mark.proposed) {
    return `sr-mark sr-mark-add ${state} ${PROPOSED_ADD}`;
  }
  return `sr-mark sr-mark-${mark.op} ${state} ${OP_CLASS[mark.op]} ${mark.proposed ? "border-2 border-dashed" : "border-2"}`;
}

export const OP_TEXT: Record<ChangeOp, string> = { add: "Added", remove: "Removed", modify: "Changed" };

export const OP_TEXT_CLASS: Record<ChangeOp, string> = {
  add: "text-emerald-400",
  remove: "text-rose-400",
  modify: "text-amber-400",
};

export const OP_STROKE: Record<ChangeOp, string> = { add: "#34d399", remove: "#fb7185", modify: "#fbbf24" };
