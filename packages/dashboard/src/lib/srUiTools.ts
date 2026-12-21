/** Drawing helpers for the UI canvas. Kinds live in @sync-rate/schema. */

export {
  UI_ELEMENT_KINDS,
  UI_KIND_LABEL,
  UI_SHAPE_KINDS,
  UI_WIDGET_KINDS,
  isUiElementKind,
  type UiElementKind,
} from "@sync-rate/schema/maps";

import { isUiElementKind, UI_KIND_LABEL, type UiElementKind } from "@sync-rate/schema/maps";

export type UiDrawTool = "select" | UiElementKind;

export function defaultSizeForKind(kind: string): { w: number; h: number } {
  switch (kind) {
    case "circle":
      return { w: 96, h: 96 };
    case "triangle":
      return { w: 120, h: 100 };
    case "line":
      return { w: 160, h: 2 };
    case "text":
    case "label":
      return { w: 160, h: 28 };
    case "textarea":
      return { w: 220, h: 80 };
    case "image":
    case "card":
    case "modal":
    case "container":
      return { w: 200, h: 120 };
    case "list":
    case "table":
      return { w: 200, h: 140 };
    case "nav":
      return { w: 280, h: 40 };
    case "slider":
      return { w: 180, h: 28 };
    case "checkbox":
    case "radio":
    case "icon":
      return { w: 28, h: 28 };
    case "toggle":
      return { w: 48, h: 28 };
    default:
      return { w: 160, h: 40 };
  }
}

export function labelForKind(kind: string): string {
  return isUiElementKind(kind) ? UI_KIND_LABEL[kind] : kind;
}

/** Kinds that store x,y as the drag start and signed w,h as deltas to the end. */
export function usesSignedBox(kind: string): boolean {
  return kind === "line" || kind === "rectangle" || kind === "circle" || kind === "triangle";
}

/**
 * Normalize a drag into element geometry.
 * Lines / free shapes: x,y = start; w,h = signed deltas (can be negative for direction/flip).
 * Widgets: positive top-left box.
 */
export function normalizeBox(x0: number, y0: number, x1: number, y1: number, kind: string): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (usesSignedBox(kind)) {
    let w = Math.round(x1 - x0);
    let h = Math.round(y1 - y0);
    if (kind !== "line") {
      if (Math.abs(w) < 16) w = w < 0 ? -16 : 16;
      if (Math.abs(h) < 12) h = h < 0 ? -12 : 12;
    } else if (w === 0 && h === 0) {
      w = 1;
    }
    return { x: Math.round(x0), y: Math.round(y0), w, h };
  }
  const x = Math.round(Math.min(x0, x1));
  const y = Math.round(Math.min(y0, y1));
  const w = Math.round(Math.abs(x1 - x0));
  const h = Math.round(Math.abs(y1 - y0));
  const fallback = defaultSizeForKind(kind);
  return {
    x,
    y,
    w: Math.max(kind === "text" || kind === "label" ? 24 : 16, w || fallback.w),
    h: Math.max(12, h || fallback.h),
  };
}

export function layoutBox(box: { x: number; y: number; w: number; h: number }): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  return {
    left: Math.min(box.x, box.x + box.w),
    top: Math.min(box.y, box.y + box.h),
    width: Math.max(1, Math.abs(box.w)),
    height: Math.max(1, Math.abs(box.h)),
  };
}

/**
 * Resize by moving the free corner/end (x+w, y+h). The opposite corner (x,y) stays put.
 * Crossing left/top of that origin is allowed (signed deltas, or flipped positive box for widgets).
 */
export function resizeByFreeCorner(
  start: { x: number; y: number; w: number; h: number },
  dx: number,
  dy: number,
  kind: string,
): { x: number; y: number; w: number; h: number } {
  if (usesSignedBox(kind)) {
    let w = Math.round(start.w + dx);
    let h = Math.round(start.h + dy);
    if (kind === "line") {
      if (w === 0 && h === 0) w = 1;
    } else {
      if (Math.abs(w) < 8) w = w < 0 ? -8 : 8;
      if (Math.abs(h) < 8) h = h < 0 ? -8 : 8;
    }
    return { x: start.x, y: start.y, w, h };
  }
  const x1 = start.x;
  const y1 = start.y;
  const x2 = start.x + start.w + dx;
  const y2 = start.y + start.h + dy;
  return {
    x: Math.round(Math.min(x1, x2)),
    y: Math.round(Math.min(y1, y2)),
    w: Math.round(Math.max(8, Math.abs(x2 - x1))),
    h: Math.round(Math.max(8, Math.abs(y2 - y1))),
  };
}

/** Move the origin corner (x,y) while keeping the free corner (x+w, y+h) fixed. */
export function resizeByOriginCorner(
  start: { x: number; y: number; w: number; h: number },
  dx: number,
  dy: number,
  kind: string,
): { x: number; y: number; w: number; h: number } {
  if (usesSignedBox(kind)) {
    let w = Math.round(start.w - dx);
    let h = Math.round(start.h - dy);
    if (kind === "line") {
      if (w === 0 && h === 0) w = 1;
    } else {
      if (Math.abs(w) < 8) w = w < 0 ? -8 : 8;
      if (Math.abs(h) < 8) h = h < 0 ? -8 : 8;
    }
    return {
      x: Math.round(start.x + dx),
      y: Math.round(start.y + dy),
      w,
      h,
    };
  }
  const x2 = start.x + start.w;
  const y2 = start.y + start.h;
  const x1 = start.x + dx;
  const y1 = start.y + dy;
  return {
    x: Math.round(Math.min(x1, x2)),
    y: Math.round(Math.min(y1, y2)),
    w: Math.round(Math.max(8, Math.abs(x2 - x1))),
    h: Math.round(Math.max(8, Math.abs(y2 - y1))),
  };
}

export function newElementId(pageId: string, kind: string): string {
  const slug = kind.replace(/[^a-z0-9]+/gi, "").toLowerCase() || "el";
  return `el:${pageId.replace(/^page:/, "")}:${slug}:${Math.random().toString(36).slice(2, 8)}`;
}
