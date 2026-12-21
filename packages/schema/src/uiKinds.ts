/** Canonical UI canvas element kinds (draw toolbar + agent prompts). */

export const UI_SHAPE_KINDS = ["rectangle", "circle", "triangle", "line", "text"] as const;

export const UI_WIDGET_KINDS = [
  "button",
  "input",
  "textarea",
  "dropdown",
  "checkbox",
  "radio",
  "toggle",
  "slider",
  "image",
  "icon",
  "list",
  "table",
  "nav",
  "tab",
  "card",
  "modal",
  "container",
  "link",
  "label",
  "other",
] as const;

export const UI_ELEMENT_KINDS = [...UI_SHAPE_KINDS, ...UI_WIDGET_KINDS] as const;

export type UiElementKind = (typeof UI_ELEMENT_KINDS)[number];

export const UI_KIND_LABEL: Record<UiElementKind, string> = {
  rectangle: "Rectangle",
  circle: "Circle",
  triangle: "Triangle",
  line: "Line",
  text: "Text",
  button: "Button",
  input: "Input",
  textarea: "Text area",
  dropdown: "Dropdown",
  checkbox: "Checkbox",
  radio: "Radio",
  toggle: "Toggle",
  slider: "Slider",
  image: "Image",
  icon: "Icon",
  list: "List",
  table: "Table",
  nav: "Nav",
  tab: "Tab",
  card: "Card",
  modal: "Modal",
  container: "Container",
  link: "Link",
  label: "Label",
  other: "Other",
};

export function isUiElementKind(value: string): value is UiElementKind {
  return (UI_ELEMENT_KINDS as readonly string[]).includes(value);
}

/** Prompt text so Sync Up / Build agents use the same kinds as the UI canvas. */
export function uiCanvasAgentGuide(): string {
  return `UI canvas layout vocabulary (use these exact "kind" strings):
- Shapes for structure and decoration: ${UI_SHAPE_KINDS.join(", ")}.
  - rectangle, circle, triangle: axis-aligned box via x,y,w,h (pixels on the page).
  - line: x,y is the start point; w,h are deltas to the end (may be negative).
  - text: put the visible string in "text" (and a short "label").
- Widgets for interactive UI: ${UI_WIDGET_KINDS.join(", ")}.
- People can draw these same shapes/widgets on the Sync Rate UI view canvas. When you map or propose UI, use this vocabulary so layouts match what the canvas can show, edit, and build from.
- Prefer real widgets (button, input, dropdown, …) for interactive controls; use shapes for chrome, dividers, and diagrams.
- Place boxes inside the page (default 1280×800), keep important controls from overlapping, and set purpose to one plain sentence.`;
}
