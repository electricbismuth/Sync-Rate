import { useEffect, useState, type ReactNode } from "react";
import { useSyncRateStore } from "../syncRateStore";

const MIN_WIDTH = 260;
const widthKey = (id: string) => `sync-rate.pane.${id}.width`;

function readWidth(id: string, fallback: number): number {
  const saved = Number(localStorage.getItem(widthKey(id)));
  return Number.isFinite(saved) && saved >= MIN_WIDTH ? saved : fallback;
}

function ExpandIcon({ full }: { full: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      {full ? (
        <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" />
      ) : (
        <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />
      )}
    </svg>
  );
}

/**
 * Right-hand pane. Drag the left wall to resize (the width is remembered per pane),
 * or use the expand button to cover the whole work area. Escape leaves full view.
 */
export default function SrSidePane({
  id,
  defaultWidth = 360,
  header,
  children,
}: {
  id: string;
  defaultWidth?: number;
  header?: ReactNode;
  children: ReactNode;
}) {
  const [width, setWidth] = useState(() => readWidth(id, defaultWidth));
  const [full, setFull] = useState(false);
  const [dragging, setDragging] = useState(false);
  const paneReturn = useSyncRateStore((s) => s.paneReturnStack[s.paneReturnStack.length - 1] ?? null);
  const returnToPane = useSyncRateStore((s) => s.returnToPane);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const startDrag = (e: React.PointerEvent) => {
    if (full) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let next = startWidth;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      next = Math.min(Math.max(MIN_WIDTH, startWidth + startX - ev.clientX), window.innerWidth - 240);
      setWidth(next);
    };
    const up = () => {
      setDragging(false);
      localStorage.setItem(widthKey(id), String(Math.round(next)));
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <aside
      className={`sr-hud border-l border-border-subtle bg-panel flex flex-col min-h-0 overflow-hidden ${full ? "absolute inset-0 z-30" : "relative shrink-0"}`}
      style={full ? undefined : { width }}
      data-testid={`side-pane-${id}`}
    >
      {!full && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to resize the side pane"
          title="Drag to resize. Double-click to reset."
          onPointerDown={startDrag}
          onDoubleClick={() => {
            setWidth(defaultWidth);
            localStorage.removeItem(widthKey(id));
          }}
          className={`absolute left-0 top-0 bottom-0 w-1.5 -ml-0.5 z-20 cursor-col-resize hover:bg-accent/40 ${dragging ? "bg-accent/60" : ""}`}
        />
      )}
      <div className="shrink-0 flex items-center gap-1 px-2 py-1 border-b border-border-subtle">
        {paneReturn && (
          <button
            type="button"
            onClick={() => returnToPane()}
            className="shrink-0 rounded-md border border-border-subtle px-2 py-1 text-[11px] text-text-secondary hover:bg-elevated hover:text-accent"
            title={`Return to ${paneReturn.label}`}
            data-testid="pane-return"
          >
            ← {paneReturn.label}
          </button>
        )}
        <div className="flex-1 min-w-0 flex items-center gap-1">{header}</div>
        <button
          type="button"
          onClick={() => setFull((f) => !f)}
          className="rounded p-1 text-text-muted hover:text-text-primary hover:bg-elevated"
          title={full ? "Back to side pane (Esc)" : "Full view"}
          aria-label={full ? "Back to side pane" : "Full view"}
          data-testid={`side-pane-${id}-full`}
        >
          <ExpandIcon full={full} />
        </button>
      </div>
      <div className={`flex-1 min-h-0 ${dragging ? "select-none" : ""}`}>{children}</div>
    </aside>
  );
}
