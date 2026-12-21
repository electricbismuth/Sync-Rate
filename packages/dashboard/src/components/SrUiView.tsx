import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { changeMarks, withProposals, type ChangeRecord } from "@sync-rate/schema/changes";
import type { UiCodeRef, UiElement, UiPage } from "@sync-rate/schema/maps";
import { startSyncJob } from "../lib/syncRateApi";
import { markClass, OP_TEXT, OP_TEXT_CLASS, toMark } from "../lib/srMarks";
import { codeNodeAt } from "../lib/srPaneTarget";
import {
  UI_KIND_LABEL,
  UI_SHAPE_KINDS,
  UI_WIDGET_KINDS,
  isUiElementKind,
  labelForKind,
  layoutBox,
  newElementId,
  normalizeBox,
  resizeByFreeCorner,
  resizeByOriginCorner,
  usesSignedBox,
  type UiDrawTool,
  type UiElementKind,
} from "../lib/srUiTools";
import { refreshGraphs, saveMapAdd, saveMapEdit, saveMapRemove, useSyncRateStore } from "../syncRateStore";
import SrSummaryEditor from "./SrSummaryEditor";
import { btnAccent } from "./SrTraceBits";

type Box = { x: number; y: number; w: number; h: number };

function MarkTag({ change }: { change: ChangeRecord | undefined }) {
  if (!change) return null;
  return (
    <span className={`text-[10px] ${OP_TEXT_CLASS[change.op]}`} title={change.note}>
      {change.status === "proposed" ? "proposed " : ""}{OP_TEXT[change.op].toLowerCase()}
    </span>
  );
}

/** Soft change tint without a rectangular outline (shapes must not look boxed). */
function uiElementMarkClass(mark: ChangeRecord | undefined): string {
  if (!mark) return "";
  if (mark.op === "remove") return "opacity-40";
  if (mark.op === "add" && mark.status === "proposed") return "opacity-90";
  if (mark.op === "add") return "";
  if (mark.op === "modify") return "";
  return "";
}

function ElementVisual({ el, box, selected }: { el: UiElement; box: Box; selected: boolean }) {
  const kind = el.kind || "other";
  const label = el.text || el.label;
  const stroke = selected ? "stroke-accent" : "stroke-text-secondary";
  const fill = selected ? "fill-accent/25" : "fill-text-secondary/15";

  if (kind === "line") {
    // box is start/end relative to the layout AABB (page units). Map that
    // viewBox onto the scaled element so both \ (0,0→w,h) and / (0,h→w,0) work.
    const x1 = box.x;
    const y1 = box.y;
    const x2 = box.x + box.w;
    const y2 = box.y + box.h;
    const vbW = Math.max(1, x1, x2);
    const vbH = Math.max(1, y1, y2);
    return (
      <svg
        className="absolute inset-0 w-full h-full overflow-visible"
        viewBox={`0 0 ${vbW} ${vbH}`}
        preserveAspectRatio="none"
      >
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} vectorEffect="non-scaling-stroke" />
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          className={stroke}
          strokeWidth={selected ? 2.5 : 2}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (kind === "circle") {
    return (
      <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        <ellipse cx="50" cy="50" rx="48" ry="48" className={`${fill} ${stroke}`} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {label ? (
          <text x="50" y="54" textAnchor="middle" className={`text-[10px] ${selected ? "fill-accent" : "fill-text-primary"}`}>
            {label.slice(0, 10)}
          </text>
        ) : null}
      </svg>
    );
  }

  if (kind === "triangle") {
    const flipX = box.w < 0;
    const flipY = box.h < 0;
    const points = flipY
      ? flipX
        ? "50,96 4,4 96,4"
        : "50,96 96,4 4,4"
      : flipX
        ? "50,4 4,96 96,96"
        : "50,4 96,96 4,96";
    return (
      <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        <polygon points={points} className={`${fill} ${stroke}`} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }

  if (kind === "rectangle") {
    return (
      <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        <rect x="1" y="1" width="98" height="98" className={`${fill} ${stroke}`} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }

  if (kind === "text" || kind === "label") {
    return (
      <div className={`absolute inset-0 flex items-center text-[12px] px-0.5 overflow-hidden ${selected ? "text-accent" : "text-text-primary"}`}>
        <span className="truncate">{label || "Text"}</span>
      </div>
    );
  }

  const widgetHint =
    kind === "dropdown" ? "▾" :
    kind === "checkbox" ? "☐" :
    kind === "radio" ? "○" :
    kind === "toggle" ? "◐" :
    kind === "input" || kind === "textarea" ? "" :
    null;

  return (
    <div
      className={`absolute inset-0 text-[11px] overflow-hidden ${
        kind === "button" ? "rounded-md" : kind === "card" || kind === "modal" || kind === "container" ? "rounded-lg" : "rounded"
      } ${selected ? "bg-accent/15 ring-1 ring-accent/70" : "bg-surface/70 ring-1 ring-border-subtle/60"}`}
    >
      <div className="px-1 py-0.5 leading-tight flex items-center gap-1 h-full">
        <span className="text-[9px] uppercase text-text-muted shrink-0">{kind}</span>
        <span className="truncate flex-1">{label}</span>
        {widgetHint && <span className="text-text-muted shrink-0">{widgetHint}</span>}
      </div>
    </div>
  );
}

type DragMode = "move" | "free" | "origin";

/** One element on a page frame. Free/origin handles can cross left/top of the other corner. */
function ElementBox({
  el,
  scale,
  selected,
  mark,
  drawing,
  onSelect,
}: {
  el: UiElement;
  page: UiPage;
  scale: number;
  selected: boolean;
  mark: ChangeRecord | undefined;
  drawing: boolean;
  onSelect: () => void;
}) {
  const [draft, setDraft] = useState<Box | null>(null);
  const drag = useRef<{ px: number; py: number; box: Box; mode: DragMode } | null>(null);
  const box = draft ?? { x: el.x, y: el.y, w: el.w, h: el.h };
  const isLine = el.kind === "line";
  const signed = usesSignedBox(el.kind);

  const begin = (event: ReactPointerEvent, mode: DragMode) => {
    if (drawing) return;
    event.stopPropagation();
    onSelect();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { px: event.clientX, py: event.clientY, box: { x: el.x, y: el.y, w: el.w, h: el.h }, mode };
  };
  const move = (event: ReactPointerEvent) => {
    const s = drag.current;
    if (!s) return;
    const dx = (event.clientX - s.px) / scale;
    const dy = (event.clientY - s.py) / scale;
    if (s.mode === "move") {
      setDraft({
        ...s.box,
        x: Math.round(s.box.x + dx),
        y: Math.round(s.box.y + dy),
      });
    } else if (s.mode === "free") {
      setDraft(resizeByFreeCorner(s.box, dx, dy, el.kind));
    } else {
      setDraft(resizeByOriginCorner(s.box, dx, dy, el.kind));
    }
  };
  const endDrag = () => {
    const s = drag.current;
    drag.current = null;
    if (!s || !draft) return;
    const next = draft.w === 0 && draft.h === 0 && isLine ? { ...draft, w: 1 } : draft;
    const changed = next.x !== el.x || next.y !== el.y || next.w !== el.w || next.h !== el.h;
    if (changed) {
      void saveMapEdit({ view: "ui", nodeId: el.id, itemKind: "element", field: "position", value: next, label: el.label })
        .catch(() => undefined)
        .finally(() => setDraft(null));
    } else {
      setDraft(null);
    }
  };

  const laid = layoutBox(box);
  const visualBox = signed || isLine ? { x: box.x - laid.left, y: box.y - laid.top, w: box.w, h: box.h } : box;
  // Handles track the true origin (x,y) and free corner (x+w,y+h), not the AABB SE corner.
  const originHandle = {
    left: (box.x - laid.left) * scale - 5,
    top: (box.y - laid.top) * scale - 5,
  };
  const freeHandle = {
    left: (box.x + box.w - laid.left) * scale - 5,
    top: (box.y + box.h - laid.top) * scale - 5,
  };

  return (
    <div
      data-ui-id={el.id}
      className={`absolute select-none ${drawing ? "pointer-events-none" : "cursor-move"} ${selected ? "z-10" : ""} ${uiElementMarkClass(mark)}`}
      style={{ left: laid.left * scale, top: laid.top * scale, width: laid.width * scale, height: laid.height * scale }}
      onPointerDown={(e) => begin(e, "move")}
      onPointerMove={move}
      onPointerUp={endDrag}
      title={`${el.label}${el.purpose ? ` - ${el.purpose}` : ""}`}
    >
      <ElementVisual el={el} box={visualBox} selected={selected} />
      {!drawing && selected && (
        <>
          <div
            className="absolute w-2.5 h-2.5 cursor-grab rounded-full bg-accent ring-2 ring-panel z-20"
            style={{ left: originHandle.left, top: originHandle.top }}
            onPointerDown={(e) => begin(e, "origin")}
            onPointerMove={move}
            onPointerUp={endDrag}
            title="Move origin corner"
          />
          <div
            className="absolute w-2.5 h-2.5 cursor-grab rounded-full bg-accent ring-2 ring-panel z-20"
            style={{ left: freeHandle.left, top: freeHandle.top }}
            onPointerDown={(e) => begin(e, "free")}
            onPointerMove={move}
            onPointerUp={endDrag}
            title="Move free corner"
          />
        </>
      )}
    </div>
  );
}

function PageFrame({
  page,
  scale,
  marks,
  tool,
  onDrew,
}: {
  page: UiPage;
  scale: number;
  marks: Map<string, ChangeRecord>;
  tool: UiDrawTool;
  onDrew: () => void;
}) {
  const selected = useSyncRateStore((s) => s.uiSelected);
  const selectUi = useSyncRateStore((s) => s.selectUi);
  const openCodePreview = useSyncRateStore((s) => s.openCodePreview);
  const setError = useSyncRateStore((s) => s.setError);
  const pageSelected = selected?.pageId === page.id && !selected.elementId;
  const drawing = tool !== "select";
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const dragging = useRef(false);
  const frameRef = useRef<HTMLDivElement>(null);

  const localPoint = (event: ReactPointerEvent) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.round(Math.min(Math.max(0, (event.clientX - rect.left) / scale), page.width)),
      y: Math.round(Math.min(Math.max(0, (event.clientY - rect.top) / scale), page.height)),
    };
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if (!drawing) {
      selectUi({ pageId: page.id });
      return;
    }
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const p = localPoint(event);
    dragging.current = true;
    setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (!dragging.current || !draft) return;
    const p = localPoint(event);
    setDraft({ ...draft, x1: p.x, y1: p.y });
  };

  const onPointerUp = () => {
    if (!drawing || !dragging.current || !draft || !isUiElementKind(tool)) {
      dragging.current = false;
      setDraft(null);
      return;
    }
    const box = normalizeBox(draft.x0, draft.y0, draft.x1, draft.y1, tool);
    dragging.current = false;
    setDraft(null);
    const id = newElementId(page.id, tool);
    const label = labelForKind(tool);
    void saveMapAdd({
      view: "ui",
      itemKind: "element",
      parentId: page.id,
      label,
      note: `Drew ${label} on ${page.name}`,
      item: {
        id,
        pageId: page.id,
        kind: tool,
        label,
        text: tool === "text" || tool === "label" ? "Text" : label,
        purpose: "",
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
      },
    })
      .then(() => {
        selectUi({ pageId: page.id, elementId: id });
        onDrew();
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  };

  const preview =
    draft && isUiElementKind(tool)
      ? normalizeBox(draft.x0, draft.y0, draft.x1, draft.y1, tool)
      : null;

  return (
    <div className="shrink-0" data-ui-id={page.id}>
      <div className="flex items-center gap-2 mb-1">
        <button type="button" className={`text-sm font-semibold hover:text-accent ${pageSelected ? "text-accent" : ""}`} onClick={() => selectUi({ pageId: page.id })}>
          {page.name}
        </button>
        {page.route && <span className="text-[11px] font-mono text-text-muted">{page.route}</span>}
        <MarkTag change={marks.get(page.id)} />
        <span className="flex-1" />
        {page.file && (
          <button type="button" className="text-[11px] text-text-muted hover:text-accent" onClick={() => openCodePreview(page.file!, page.line ?? 1)}>Code</button>
        )}
      </div>
      <div
        ref={frameRef}
        className={`relative rounded-lg border bg-panel ${pageSelected ? "border-accent" : "border-border-subtle"} ${markClass(toMark(marks.get(page.id)))} ${drawing ? "cursor-crosshair" : ""}`}
        style={{ width: page.width * scale, height: page.height * scale }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {page.elements.map((el) => (
          <ElementBox
            key={el.id}
            el={el}
            page={page}
            scale={scale}
            selected={selected?.elementId === el.id}
            mark={marks.get(el.id)}
            drawing={drawing}
            onSelect={() => selectUi({ pageId: page.id, elementId: el.id })}
          />
        ))}
        {preview && (() => {
          const laid = layoutBox(preview);
          if (tool === "line") {
            const x1 = preview.x - laid.left;
            const y1 = preview.y - laid.top;
            const x2 = preview.x + preview.w - laid.left;
            const y2 = preview.y + preview.h - laid.top;
            const vbW = Math.max(1, x1, x2);
            const vbH = Math.max(1, y1, y2);
            return (
              <svg
                className="absolute pointer-events-none overflow-visible"
                style={{ left: laid.left * scale, top: laid.top * scale, width: laid.width * scale, height: laid.height * scale }}
                viewBox={`0 0 ${vbW} ${vbH}`}
                preserveAspectRatio="none"
              >
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-accent" strokeWidth={2} strokeDasharray="4 3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
            );
          }
          return (
            <div
              className={`absolute pointer-events-none bg-accent/10 ${tool === "circle" ? "rounded-full" : ""}`}
              style={{
                left: laid.left * scale,
                top: laid.top * scale,
                width: laid.width * scale,
                height: laid.height * scale,
                boxShadow: "inset 0 0 0 1.5px var(--color-accent, #38bdf8)",
              }}
            />
          );
        })()}
      </div>
    </div>
  );
}

function codeChipsFor(item: { file?: string; line?: number; label?: string; refs?: UiCodeRef[] }): UiCodeRef[] {
  const chips: UiCodeRef[] = [];
  const seen = new Set<string>();
  const push = (ref: UiCodeRef) => {
    const key = `${ref.file}#${ref.line ?? 0}|${ref.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    chips.push(ref);
  };
  if (item.file) push({ file: item.file, line: item.line, label: item.label || item.file, role: "render" });
  for (const ref of item.refs ?? []) push(ref);
  return chips;
}

function CodeChips({ refs }: { refs: UiCodeRef[] }) {
  const graph = useSyncRateStore((s) => s.graph);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const leavePaneTo = useSyncRateStore((s) => s.leavePaneTo);
  const setStatus = useSyncRateStore((s) => s.setStatus);
  if (!refs.length) return <p className="text-[11px] text-text-muted">No linked code yet for this item.</p>;
  return (
    <div className="space-y-1.5" data-testid="ui-code-chips">
      <div className="text-[10px] uppercase tracking-wide text-text-muted">Code that interacts</div>
      <div className="flex flex-wrap gap-1.5">
        {refs.map((ref) => (
          <button
            key={`${ref.file}:${ref.line ?? 0}:${ref.label}`}
            type="button"
            className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] text-accent hover:bg-accent/25"
            title={`${ref.file}${ref.line ? `:${ref.line}` : ""}${ref.role ? ` · ${ref.role}` : ""} · open function pane`}
            onClick={() => {
              const node = codeNodeAt(graph, ref.file, ref.line, ref.label);
              if (!node) {
                setStatus(`No Code Map node found for ${ref.label} yet. Run Sync up, then try again.`);
                return;
              }
              leavePaneTo(() => focusItem("code-map", node.id), "UI");
            }}
          >
            {ref.role && <span className="text-[9px] uppercase text-text-muted">{ref.role}</span>}
            <span className="truncate max-w-[10rem]">{ref.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function KindPicker({ el }: { el: UiElement }) {
  const value = isUiElementKind(el.kind) ? el.kind : "other";
  return (
    <label className="block space-y-1">
      <span className="text-[10px] uppercase tracking-wide text-text-muted">Type</span>
      <select
        className="w-full rounded-md border border-border-subtle bg-surface px-2 py-1.5 text-sm"
        value={value}
        data-testid="ui-kind-picker"
        onChange={(e) => {
          const kind = e.target.value as UiElementKind;
          void saveMapEdit({
            view: "ui",
            nodeId: el.id,
            itemKind: "element",
            field: "kind",
            value: kind,
            label: el.label,
          }).catch(() => undefined);
        }}
      >
        <optgroup label="Shapes">
          {UI_SHAPE_KINDS.map((k) => (
            <option key={k} value={k}>{UI_KIND_LABEL[k]}</option>
          ))}
        </optgroup>
        <optgroup label="Widgets">
          {UI_WIDGET_KINDS.map((k) => (
            <option key={k} value={k}>{UI_KIND_LABEL[k]}</option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}

function Inspector({ page, el }: { page: UiPage; el: UiElement | undefined }) {
  const selectUi = useSyncRateStore((s) => s.selectUi);
  const setError = useSyncRateStore((s) => s.setError);

  const deleteElement = () => {
    if (!el) return;
    void saveMapRemove({
      view: "ui",
      nodeId: el.id,
      itemKind: "element",
      label: el.label,
      note: `Removed ${el.label} from ${page.name}`,
    })
      .then(() => selectUi({ pageId: page.id }))
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  };

  if (el) {
    return (
      <div className="space-y-3" data-testid="ui-inspector">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wide text-text-muted">{el.kind} on {page.name}</div>
            <h3 className="font-heading font-semibold truncate">{el.label}</h3>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-md border border-rose-400/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-400/10"
            data-testid="ui-delete-element"
            onClick={deleteElement}
          >
            Delete
          </button>
        </div>
        <KindPicker el={el} />
        <SrSummaryEditor view="ui" nodeId={el.id} itemKind="element" field="label" value={el.label} label={el.label} title="Name" singleLine />
        <SrSummaryEditor view="ui" nodeId={el.id} itemKind="element" field="text" value={el.text} label={el.label} title="Text shown" placeholder="No visible text." singleLine />
        <SrSummaryEditor view="ui" nodeId={el.id} itemKind="element" field="purpose" value={el.purpose} label={el.label} title="Purpose" placeholder="No purpose yet." />
        <p className="text-[11px] text-text-muted font-mono">x {el.x}, y {el.y}, {el.w} × {el.h}</p>
        <CodeChips refs={codeChipsFor({ ...el, label: el.label })} />
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="ui-inspector">
      <div>
        <div className="text-[10px] uppercase tracking-wide text-text-muted">Page</div>
        <h3 className="font-heading font-semibold">{page.name}</h3>
      </div>
      <SrSummaryEditor view="ui" nodeId={page.id} itemKind="page" field="name" value={page.name} label={page.name} title="Name" singleLine />
      <SrSummaryEditor view="ui" nodeId={page.id} itemKind="page" field="route" value={page.route} label={page.name} title="Route" placeholder="No route." singleLine />
      <SrSummaryEditor view="ui" nodeId={page.id} itemKind="page" field="purpose" value={page.purpose} label={page.name} title="Purpose" placeholder="No purpose yet." />
      <p className="text-[11px] text-text-muted">{page.elements.length} elements · {page.width} x {page.height}</p>
      <CodeChips refs={codeChipsFor({ ...page, label: page.name })} />
    </div>
  );
}

/** Details pane content for the UI view (shared side pane). */
export function SrUiInfo() {
  const baseDoc = useSyncRateStore((s) => s.uiCanvas);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const selected = useSyncRateStore((s) => s.uiSelected);
  const running = useSyncRateStore((s) => s.syncJob?.status === "running");
  const session = useSyncRateStore((s) => s.session);
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setView = useSyncRateStore((s) => s.setView);
  const setError = useSyncRateStore((s) => s.setError);
  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const doc = useMemo(() => withProposals("ui", baseDoc, changes, projectName), [baseDoc, changes, projectName]);

  const loadSaved = () => {
    if (!session) return;
    void refreshGraphs(session.projectId, session.projectPath).catch((err) =>
      setError(err instanceof Error ? err.message : String(err)),
    );
  };

  const findPages = async () => {
    if (!session) return;
    try {
      if (running) setSyncJob(null);
      setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["ui"] }));
      setView("sync");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const selPage = selected && doc ? doc.pages.find((p) => p.id === selected.pageId) : undefined;
  const selEl = selPage && selected?.elementId ? selPage.elements.find((e) => e.id === selected.elementId) : undefined;

  if (selPage) return <Inspector page={selPage} el={selEl} />;

  return (
    <div className="space-y-2 text-sm text-text-muted p-1" data-testid="ui-inspector-empty">
      <p>Click a page title or an element to edit its name, text, and purpose.</p>
      <p className="text-[11px]">Use the draw tools to add shapes and widgets. Moves and edits are saved as changes.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnAccent} disabled={!session} onClick={loadSaved}>
          Load saved pages
        </button>
        <button type="button" className={btnAccent} disabled={!session} onClick={() => void findPages()}>
          {running ? "Find GUI pages anyway" : "Find GUI pages"}
        </button>
      </div>
    </div>
  );
}

function ToolButton({
  active,
  label,
  onClick,
  title,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-[11px] ${
        active
          ? "border-accent bg-accent/20 text-accent"
          : "border-border-subtle text-text-secondary hover:bg-elevated hover:text-accent"
      }`}
    >
      {label}
    </button>
  );
}

/** UI view (plugin): pick a page in the left list; canvas shows that one page. */
export default function SrUiView() {
  const baseDoc = useSyncRateStore((s) => s.uiCanvas);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const viewFocus = useSyncRateStore((s) => s.viewFocus);
  const session = useSyncRateStore((s) => s.session);
  const running = useSyncRateStore((s) => s.syncJob?.status === "running");
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setView = useSyncRateStore((s) => s.setView);
  const setError = useSyncRateStore((s) => s.setError);
  const setSidePaneTab = useSyncRateStore((s) => s.setSidePaneTab);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const [scale, setScale] = useState(0.5);
  const [tool, setTool] = useState<UiDrawTool>("select");

  const selected = useSyncRateStore((s) => s.uiSelected);
  const selectUi = useSyncRateStore((s) => s.selectUi);
  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const doc = useMemo(() => withProposals("ui", baseDoc, changes, projectName), [baseDoc, changes, projectName]);
  const marks = useMemo(() => changeMarks(changes, "ui"), [changes]);

  // Recover after sidecar/HMR blips that leave the store without ui-canvas.
  useEffect(() => {
    if (!session || baseDoc) return;
    void refreshGraphs(session.projectId, session.projectPath);
  }, [session?.projectId, session?.projectPath, baseDoc]);

  // Keep one page selected so the canvas always shows a page when maps load.
  useEffect(() => {
    if (!doc?.pages.length) return;
    if (selected?.pageId && doc.pages.some((p) => p.id === selected.pageId)) return;
    selectUi({ pageId: doc.pages[0].id });
  }, [doc, selected?.pageId, selectUi]);

  useEffect(() => {
    if (viewFocus?.view !== "ui") return;
    const timer = window.setTimeout(() => {
      document.querySelector(`[data-ui-id="${CSS.escape(viewFocus.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [viewFocus]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTool("select");
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (typing) return;
      if ((event.key === "Delete" || event.key === "Backspace") && selected?.elementId && doc) {
        const page = doc.pages.find((p) => p.id === selected.pageId);
        const el = page?.elements.find((e) => e.id === selected.elementId);
        if (!page || !el) return;
        event.preventDefault();
        void saveMapRemove({
          view: "ui",
          nodeId: el.id,
          itemKind: "element",
          label: el.label,
          note: `Removed ${el.label} from ${page.name}`,
        })
          .then(() => selectUi({ pageId: page.id }))
          .catch((err) => setError(err instanceof Error ? err.message : String(err)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, doc, selectUi, setError]);

  const loadSaved = () => {
    if (!session) return;
    void refreshGraphs(session.projectId, session.projectPath).catch((err) =>
      setError(err instanceof Error ? err.message : String(err)),
    );
  };

  const findPages = async () => {
    if (!session) return;
    try {
      // Clear a stale "running" job left over after a sidecar restart.
      if (running) setSyncJob(null);
      setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["ui"] }));
      setView("sync");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  if (!doc || !doc.pages.length) {
    return (
      <div className="h-full flex items-center justify-center p-8" data-testid="ui-empty">
        <div className="max-w-md text-center space-y-3">
          <h2 className="font-heading text-lg font-semibold">{doc && !doc.hasGui ? "No GUI found" : "No UI pages yet"}</h2>
          <p className="text-sm text-text-secondary">
            {doc && !doc.hasGui
              ? doc.summary || "The agent did not find screens or windows in this project."
              : "The UI view lists each screen of the app. Select a page to edit its layout, text, and purpose on the canvas."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={!session}
              onClick={loadSaved}
              className="rounded-lg border border-border-subtle px-4 py-2 text-sm font-medium hover:bg-elevated disabled:opacity-40"
            >
              Load saved pages
            </button>
            <button
              type="button"
              disabled={!session}
              onClick={() => void findPages()}
              className="rounded-lg bg-accent/90 text-on-accent text-sm font-medium px-4 py-2 disabled:opacity-40"
            >
              Find GUI pages
            </button>
          </div>
          {running && (
            <p className="text-[11px] text-text-muted">A sync was marked running; Find GUI pages will clear it and start a new UI sync.</p>
          )}
        </div>
      </div>
    );
  }

  const focusIndex = selected?.pageId ? doc.pages.findIndex((p) => p.id === selected.pageId) : -1;
  const focusPage = focusIndex >= 0 ? doc.pages[focusIndex] : doc.pages[0];
  const pageCount = doc.pages.length;

  const goPage = (delta: number) => {
    if (!pageCount) return;
    const base = focusIndex < 0 ? 0 : focusIndex;
    const i = (base + delta + pageCount) % pageCount;
    const page = doc.pages[i];
    selectUi({ pageId: page.id });
    window.setTimeout(() => {
      document.querySelector(`[data-ui-id="${CSS.escape(page.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    }, 40);
  };

  return (
    <div className="h-full flex min-h-0 overflow-hidden" data-testid="ui-view">
      <aside className="w-60 shrink-0 self-stretch border-r border-border-subtle bg-panel overflow-y-auto overflow-x-hidden p-2 space-y-2 z-10">
        <div className="px-1 sticky top-0 bg-panel pb-1 z-[1]">
          <h2 className="text-sm font-semibold">Pages ({doc.pages.length})</h2>
          <p className="text-[11px] text-text-muted">Click a page to show it on the canvas.</p>
        </div>
        {doc.pages.map((page) => {
          const active = focusPage?.id === page.id;
          return (
            <button
              key={page.id}
              type="button"
              onClick={() => selectUi({ pageId: page.id })}
              className={`w-full text-left rounded-lg border p-2 bg-surface ${active ? "border-accent/50 ring-1 ring-accent/30" : "border-border-subtle hover:border-accent/40"} ${markClass(toMark(marks.get(page.id)))}`}
              data-testid="ui-page-card"
            >
              <div className="flex items-center gap-1.5">
                <span className={`text-sm font-medium truncate flex-1 ${active ? "text-accent" : ""}`}>{page.name}</span>
                <MarkTag change={marks.get(page.id)} />
              </div>
              {page.route && <div className="text-[10px] font-mono text-text-muted truncate">{page.route}</div>}
              {page.purpose && <p className="text-[11px] text-text-secondary line-clamp-2 mt-0.5">{page.purpose}</p>}
              <div className="mt-1 text-[10px] text-text-muted">{page.elements.length} elements</div>
            </button>
          );
        })}
      </aside>
      <div className="flex-1 min-w-0 min-h-0 overflow-auto p-4" data-testid="ui-canvas">
        <div className="flex items-center gap-3 mb-2 text-[11px] text-text-secondary flex-wrap">
          <span className="font-semibold text-text-primary text-sm">Canvas</span>
          {focusPage && (
            <div className="flex items-center gap-1" data-testid="ui-page-nav">
              <button
                type="button"
                className="rounded-md border border-border-subtle px-2 py-1 hover:bg-elevated hover:text-accent disabled:opacity-40"
                disabled={pageCount < 2}
                onClick={() => goPage(-1)}
                aria-label="Previous page"
              >
                Prev
              </button>
              <span className="px-1.5 font-medium text-text-primary truncate max-w-[10rem]" title={focusPage.name}>
                {focusPage.name} ({Math.max(1, focusIndex + 1)}/{pageCount})
              </span>
              <button
                type="button"
                className="rounded-md border border-border-subtle px-2 py-1 hover:bg-elevated hover:text-accent disabled:opacity-40"
                disabled={pageCount < 2}
                onClick={() => goPage(1)}
                aria-label="Next page"
              >
                Next
              </button>
            </div>
          )}
          <label className="flex items-center gap-1.5">
            Zoom
            <input type="range" min={20} max={100} value={Math.round(scale * 100)} onChange={(e) => setScale(Number(e.target.value) / 100)} />
            <span className="font-mono w-9">{Math.round(scale * 100)}%</span>
          </label>
          {doc.summary && <span className="truncate text-text-muted flex-1 min-w-[8rem]">{doc.summary}</span>}
          <button
            type="button"
            className="rounded-md border border-border-subtle px-2.5 py-1 text-xs text-text-secondary hover:bg-elevated hover:text-accent"
            data-testid="ui-open-agent"
            onClick={() => {
              showSummary(false);
              setSidePaneTab("agent");
            }}
          >
            Agent
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mb-3" data-testid="ui-draw-toolbar">
          <ToolButton active={tool === "select"} label="Select" onClick={() => setTool("select")} />
          <span className="text-[10px] uppercase tracking-wide text-text-muted mx-1">Shapes</span>
          {UI_SHAPE_KINDS.map((kind) => (
            <ToolButton
              key={kind}
              active={tool === kind}
              label={UI_KIND_LABEL[kind]}
              onClick={() => setTool(kind)}
            />
          ))}
          <span className="text-[10px] uppercase tracking-wide text-text-muted mx-1">Widgets</span>
          {UI_WIDGET_KINDS.map((kind) => (
            <ToolButton
              key={kind}
              active={tool === kind}
              label={UI_KIND_LABEL[kind]}
              onClick={() => setTool(kind)}
            />
          ))}
          {tool !== "select" && (
            <span className="text-[11px] text-text-muted ml-1">Drag on the page to draw · Esc to select</span>
          )}
        </div>
        {focusPage ? (
          <PageFrame
            key={focusPage.id}
            page={focusPage}
            scale={scale}
            marks={marks}
            tool={tool}
            onDrew={() => setTool("select")}
          />
        ) : (
          <div className="h-[60%] flex items-center justify-center rounded-xl border-2 border-dashed border-border-subtle text-sm text-text-muted">
            Select a page from the list
          </div>
        )}
      </div>
    </div>
  );
}
