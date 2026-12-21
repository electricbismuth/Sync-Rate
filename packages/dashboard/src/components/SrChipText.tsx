import type { ReactNode } from "react";
import type { AskChipKind } from "../lib/srAskChips";
import { ASK_CHIP_RE } from "../lib/srAskChips";
import { useSyncRateStore } from "../syncRateStore";

const CHIP_LOOK: Record<AskChipKind, { className: string; mark: string; title: string; testId: string }> = {
  node: {
    className: "border-emerald-400/45 bg-emerald-400/12 text-emerald-200 hover:bg-emerald-400/22",
    mark: "Map",
    title: "Open this on the Code Map",
    testId: "ask-node-chip",
  },
  code: {
    className: "border-amber-400/45 bg-amber-400/12 text-amber-100 hover:bg-amber-400/22",
    mark: "Code",
    title: "Open this line in the code preview",
    testId: "ask-code-chip",
  },
  query: {
    className: "border-sky-400/50 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25",
    mark: "Query",
    title: "Show this ask query on the Code Map",
    testId: "ask-query-chip",
  },
};

/** Renders ask-mode citations. Node → Code Map; code → preview; query → map filter. */
export default function SrChipText({ text }: { text: string }) {
  const selectNode = useSyncRateStore((s) => s.selectNode);
  const setView = useSyncRateStore((s) => s.setView);
  const setSidePaneTab = useSyncRateStore((s) => s.setSidePaneTab);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const closeCodePreview = useSyncRateStore((s) => s.closeCodePreview);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const applyAskQuery = useSyncRateStore((s) => s.applyAskQuery);
  const leavePaneTo = useSyncRateStore((s) => s.leavePaneTo);
  const parts: Array<{ key: string; node?: ReactNode }> = [];
  let last = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(ASK_CHIP_RE);
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push({ key: `t${last}`, node: text.slice(last, match.index) });
    const kind = match[1] as AskChipKind;
    const target = match[2];
    const label = match[3];
    const look = CHIP_LOOK[kind] ?? CHIP_LOOK.node;
    parts.push({
      key: `c${match.index}`,
      node: (
        <button
          type="button"
          className={`mx-0.5 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] align-baseline ${look.className}`}
          title={look.title}
          data-testid={look.testId}
          onClick={() => {
            if (kind === "query") {
              const nodeIds = target.split(",").map((id) => id.trim()).filter(Boolean);
              leavePaneTo(() => applyAskQuery(label, nodeIds));
              return;
            }
            if (kind === "node") {
              leavePaneTo(() => {
                closeCodePreview();
                showSummary(false);
                setSidePaneTab("details");
                selectNode(target);
                setView("code-map");
              });
              return;
            }
            const hash = target.lastIndexOf("#");
            const file = hash >= 0 ? target.slice(0, hash) : target;
            const line = hash >= 0 ? Number(target.slice(hash + 1)) : 1;
            leavePaneTo(() => openCodePreview(file, Number.isFinite(line) && line > 0 ? line : 1));
          }}
        >
          <span className="text-[9px] uppercase tracking-wide opacity-80 font-semibold shrink-0">{look.mark}</span>
          <span className="truncate max-w-[14rem]">{label}</span>
        </button>
      ),
    });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ key: `t${last}`, node: text.slice(last) });
  return <span className="whitespace-pre-wrap">{parts.map((p) => <span key={p.key}>{p.node}</span>)}</span>;
}
