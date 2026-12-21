import { describe, expect, it } from "vitest";
import { layoutBox, normalizeBox, resizeByFreeCorner } from "./srUiTools";
import { readUiCanvas } from "@sync-rate/schema/maps";

describe("line diagonals", () => {
  it("keeps \\ from (0,0) to (2,2) as positive deltas", () => {
    const box = normalizeBox(0, 0, 2, 2, "line");
    expect(box).toEqual({ x: 0, y: 0, w: 2, h: 2 });
    const laid = layoutBox(box);
    expect(laid).toEqual({ left: 0, top: 0, width: 2, height: 2 });
    expect(box.x + box.w).toBe(2);
    expect(box.y + box.h).toBe(2);
  });

  it("keeps / from (0,2) to (2,0) as signed height", () => {
    const box = normalizeBox(0, 2, 2, 0, "line");
    expect(box).toEqual({ x: 0, y: 2, w: 2, h: -2 });
    const laid = layoutBox(box);
    expect(laid).toEqual({ left: 0, top: 0, width: 2, height: 2 });
    expect(box.x + box.w).toBe(2);
    expect(box.y + box.h).toBe(0);
  });

  it("lets the free corner cross into \\ from /", () => {
    // Start as / : (0,2)→(2,0). Drag free end down to (2,2) → (0,2)→(2,2) horizontal-ish;
    // Drag free to get \\ from origin (0,0): start at / then move origin up.
    const slash = { x: 0, y: 2, w: 2, h: -2 };
    const backslash = resizeByFreeCorner(slash, 0, 4, "line");
    // free was (2,0), +dy 4 → (2,4); start fixed (0,2) → w=2, h=2
    expect(backslash).toEqual({ x: 0, y: 2, w: 2, h: 2 });
    expect(backslash.y + backslash.h).toBe(4);
  });

  it("readUiCanvas preserves negative line height", () => {
    const doc = readUiCanvas({
      version: "1.0.0",
      kind: "ui-canvas",
      projectName: "t",
      hasGui: true,
      summary: "",
      pages: [
        {
          id: "page:a",
          name: "A",
          route: "/",
          purpose: "",
          width: 100,
          height: 100,
          elements: [
            { id: "el:a", kind: "line", label: "L", text: "", purpose: "", x: 0, y: 2, w: 2, h: -2 },
            { id: "el:b", kind: "line", label: "M", text: "", purpose: "", x: 0, y: 0, w: 2, h: 2 },
          ],
        },
      ],
    });
    expect(doc?.pages[0].elements[0]).toMatchObject({ x: 0, y: 2, w: 2, h: -2 });
    expect(doc?.pages[0].elements[1]).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
  });
});
