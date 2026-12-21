/** Chips the ask agent may put in its answer. */

export type AskChipKind = "node" | "code" | "query";

export interface AskChip {
  kind: AskChipKind;
  target: string;
  label: string;
  index: number;
  length: number;
}

export const ASK_CHIP_RE = /\[\[(node|code|query):([^\]|]+)\|([^\]]+)\]\]/g;

export function parseAskChips(text: string): AskChip[] {
  const out: AskChip[] = [];
  const re = new RegExp(ASK_CHIP_RE);
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    out.push({
      kind: match[1] as AskChipKind,
      target: match[2],
      label: match[3],
      index: match.index,
      length: match[0].length,
    });
  }
  return out;
}

/** Last complete query chip in the text, if any. */
export function latestAskQuery(text: string): { label: string; nodeIds: string[] } | null {
  const chips = parseAskChips(text).filter((c) => c.kind === "query");
  const last = chips[chips.length - 1];
  if (!last) return null;
  const nodeIds = last.target.split(",").map((id) => id.trim()).filter(Boolean);
  if (!nodeIds.length) return null;
  return { label: last.label.trim() || "Ask query", nodeIds };
}
