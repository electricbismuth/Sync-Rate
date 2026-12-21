import { ControlButton, Controls } from "@xyflow/react";
import type { MapLayout } from "../lib/srCodeTree";
import { useSyncRateStore } from "../syncRateStore";

const LAYOUTS: Array<{ id: MapLayout; label: string }> = [
  { id: "left-right", label: "Left to right: nodes open to the right" },
  { id: "top-down", label: "Top down: nodes open downward" },
  { id: "dendrogram", label: "Circular dendrogram: each generation sits on the next ring" },
  { id: "alluvial", label: "Alluvial: each generation is a column, and links flow across" },
];

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function LockIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1.5" {...line} />
      <path d={open ? "M5.5 7V5a2.5 2.5 0 0 1 4.8-1" : "M5.5 7V5a2.5 2.5 0 0 1 5 0v2"} {...line} />
    </svg>
  );
}

function LayoutIcon({ layout }: { layout: MapLayout }) {
  if (layout === "left-right") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <rect x="1" y="6.5" width="4" height="3" rx="0.8" {...line} />
        <rect x="11" y="2" width="4" height="3" rx="0.8" {...line} />
        <rect x="11" y="11" width="4" height="3" rx="0.8" {...line} />
        <path d="M5 8h3M8 3.5v9M8 3.5h3M8 12.5h3" {...line} />
      </svg>
    );
  }
  if (layout === "top-down") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <rect x="6" y="1" width="4" height="3" rx="0.8" {...line} />
        <rect x="1.5" y="11" width="4" height="3" rx="0.8" {...line} />
        <rect x="10.5" y="11" width="4" height="3" rx="0.8" {...line} />
        <path d="M8 4v3M3.5 7h9M3.5 7v4M12.5 7v4" {...line} />
      </svg>
    );
  }
  if (layout === "dendrogram") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="1.5" {...line} />
        <circle cx="8" cy="8" r="4.2" {...line} />
        <circle cx="8" cy="8" r="6.6" {...line} />
        <path d="M8 6.5V2.2M11.2 9.8l2.6 1.6M4.8 9.8 2.2 11.4" {...line} />
        <circle cx="8" cy="1.6" r="1" {...line} />
        <circle cx="14.2" cy="11.6" r="1" {...line} />
        <circle cx="1.8" cy="11.6" r="1" {...line} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="2" width="3" height="2.2" rx="0.6" {...line} />
      <rect x="1" y="6.9" width="3" height="2.2" rx="0.6" {...line} />
      <rect x="1" y="11.8" width="3" height="2.2" rx="0.6" {...line} />
      <rect x="12" y="4.2" width="3" height="2.2" rx="0.6" {...line} />
      <rect x="12" y="9.4" width="3" height="2.2" rx="0.6" {...line} />
      <path d="M4 3.1C7 3.1 9 5.3 12 5.3M4 8C7.2 8 8.8 5.3 12 5.3M4 12.9C7 12.9 9 10.5 12 10.5" {...line} />
    </svg>
  );
}

/** Quick button drawn on a map node. Selecting a node lights this up and highlights every node linked to it. */
export function FocusNodeButton({ active, linking, onFocus }: { active: boolean; linking?: boolean; onFocus: () => void }) {
  const on = active || linking;
  return (
    <button
      type="button"
      className={`nodrag nopan shrink-0 h-5 w-5 rounded-full border grid place-items-center ${on ? "border-accent text-accent bg-accent/20" : "border-border-subtle text-text-muted hover:text-accent hover:border-accent/50"}`}
      title={linking ? "Connected nodes are highlighted. Click to center the layout on this node." : active ? "This node is the focus. Click to clear it." : "Make this the focus node and highlight what it connects to"}
      aria-label={active ? "Clear focus node" : "Make this the focus node"}
      aria-pressed={on}
      onClick={(event) => {
        event.stopPropagation();
        onFocus();
      }}
    >
      <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
        <circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 1.6v2.4M8 12v2.4M1.6 8h2.4M12 8h2.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/** Top-left map controls: zoom, fit, lock/unlock dragging, then the node layout styles. */
export default function SrMapControls({ tree }: { tree: "code-map" | "flows" | "lineage" }) {
  const unlocked = useSyncRateStore((s) => s.layoutUnlocked);
  const setUnlocked = useSyncRateStore((s) => s.setLayoutUnlocked);
  const layout = useSyncRateStore((s) => s.mapLayout[tree]);
  const setLayout = useSyncRateStore((s) => s.setMapLayout);
  return (
    <Controls position="top-left" showInteractive={false}>
      <ControlButton
        onClick={() => setUnlocked(!unlocked)}
        className={unlocked ? "sr-active" : ""}
        title={unlocked ? "Layout unlocked: drag nodes to move them. Click to lock." : "Unlock layout to drag nodes"}
        aria-label={unlocked ? "Lock layout" : "Unlock layout"}
        aria-pressed={unlocked}
        data-testid="map-unlock"
      >
        <LockIcon open={unlocked} />
      </ControlButton>
      {LAYOUTS.map((l, i) => (
        <ControlButton
          key={l.id}
          onClick={() => setLayout(tree, l.id)}
          className={`${layout === l.id ? "sr-active" : ""} ${i === 0 ? "sr-gap" : ""}`}
          title={l.label}
          aria-label={l.label}
          aria-pressed={layout === l.id}
          data-testid={`map-layout-${l.id}`}
        >
          <LayoutIcon layout={l.id} />
        </ControlButton>
      ))}
    </Controls>
  );
}
