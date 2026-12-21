import { describe, expect, it } from "vitest";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { sampleDoc } from "../test/fixtures";
import { buildCodeTree, layoutTree, visibleIds, type MapLayout } from "./srCodeTree";
import { focusMapIds } from "./srTrace";

const node = (id: string, type: string, name: string, extra: Record<string, unknown> = {}) =>
  ({ id, type, name, summary: "", tags: [], complexity: "simple", ...extra }) as KnowledgeGraph["nodes"][number];
const contains = (source: string, target: string) => ({ source, target, type: "contains", direction: "forward", weight: 1 }) as KnowledgeGraph["edges"][number];

const graph: KnowledgeGraph = {
  version: "1.0.0",
  project: { name: "demo", languages: [], frameworks: [], description: "", analyzedAt: "", gitCommitHash: "" },
  nodes: [
    node("file:src/Open.tsx", "file", "Open.tsx", { filePath: "src/Open.tsx" }),
    node("file:server/open.ts", "file", "open.ts", { filePath: "server/open.ts" }),
    node("fn:onClick", "function", "onClick", { filePath: "src/Open.tsx", lineRange: [10, 20] }),
    node("fn:other", "function", "other", { filePath: "src/Open.tsx", lineRange: [30, 40] }),
    node("fn:handler", "function", "handler", { filePath: "server/open.ts", lineRange: [1, 9] }),
    node("var:x", "variable", "x", { filePath: "src/Open.tsx", lineRange: [11, 11] }),
  ],
  edges: [
    contains("file:src/Open.tsx", "fn:onClick"),
    contains("file:src/Open.tsx", "fn:other"),
    contains("file:server/open.ts", "fn:handler"),
    contains("fn:onClick", "var:x"),
  ],
  layers: [],
  tour: [],
};

function layout(mode: MapLayout) {
  const tree = buildCodeTree(graph, null);
  const expanded = new Set([...tree.items.values()].filter((i) => i.children.length).map((i) => i.id));
  const shown = visibleIds(tree, expanded);
  return { tree, pos: layoutTree(tree, shown, undefined, mode), shown };
}

describe("map layouts", () => {
  it("places every visible node without overlaps in each style", () => {
    for (const mode of ["left-right", "top-down", "dendrogram", "alluvial"] as const) {
      const { pos, shown } = layout(mode);
      expect(Object.keys(pos).sort()).toEqual([...shown].sort());
      const points = shown.map((id) => pos[id]);
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const apart = Math.abs(points[i].x - points[j].x) >= 240 || Math.abs(points[i].y - points[j].y) >= 100;
          expect(apart, `${mode}: ${shown[i]} and ${shown[j]} overlap`).toBe(true);
        }
      }
    }
  });

  it("opens children to the right, downward, or outward", () => {
    const lr = layout("left-right").pos;
    expect(lr["fn:onClick"].x).toBeGreaterThan(lr["file:src/Open.tsx"].x);
    const td = layout("top-down").pos;
    expect(td["fn:onClick"].y).toBeGreaterThan(td["file:src/Open.tsx"].y);
    const radial = layout("dendrogram").pos;
    const dist = (p: { x: number; y: number }) => Math.hypot(p.x + 110, p.y + 40);
    expect(dist(radial["var:x"])).toBeGreaterThan(dist(radial["fn:onClick"]));
    expect(dist(radial["fn:onClick"])).toBeGreaterThan(dist(radial["file:src/Open.tsx"]));
  });

  it("puts the focus node at the center of a circular dendrogram and on the alluvial spine", () => {
    const tree = buildCodeTree(graph, null);
    const expanded = new Set([...tree.items.values()].filter((i) => i.children.length).map((i) => i.id));
    const shown = visibleIds(tree, expanded);
    const center = (p: { x: number; y: number }) => Math.hypot(p.x + 110, p.y + 40);
    const dendro = layoutTree(tree, shown, undefined, "dendrogram", "fn:onClick");
    expect(center(dendro["fn:onClick"])).toBeLessThan(center(dendro["file:src/Open.tsx"]));
    const flow = layoutTree(tree, shown, undefined, "alluvial", "fn:onClick");
    expect(flow["fn:onClick"].y).toBe(flow["file:src/Open.tsx"].y);
    expect(flow["fn:onClick"].x).toBeGreaterThan(flow["file:src/Open.tsx"].x);
  });
});

describe("Code Map kind filters", () => {
  it("hides variables by default filter and punches functions through omitted classes", () => {
    const withClass: KnowledgeGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        node("class:Box", "class", "Box", { filePath: "src/Open.tsx", lineRange: [1, 50] }),
      ],
      edges: [
        contains("file:src/Open.tsx", "class:Box"),
        contains("class:Box", "fn:onClick"),
        contains("class:Box", "fn:other"),
        contains("fn:onClick", "var:x"),
        contains("file:server/open.ts", "fn:handler"),
      ],
    };
    const tree = buildCodeTree(withClass, null);
    const expanded = new Set([...tree.items.values()].filter((i) => i.children.length).map((i) => i.id));
    const noVars = visibleIds(tree, expanded, null, new Set(["file", "class", "function"]));
    expect(noVars).not.toContain("var:x");
    expect(noVars).toContain("fn:onClick");
    const noClasses = visibleIds(tree, expanded, null, new Set(["file", "function"]));
    expect(noClasses).not.toContain("class:Box");
    expect(noClasses).toContain("fn:onClick");
    const pos = layoutTree(tree, noClasses, undefined, "left-right");
    expect(pos["fn:onClick"]).toBeTruthy();
    expect(pos["fn:onClick"].x).toBeGreaterThan(pos["file:src/Open.tsx"].x);
  });
});

describe("Show on Code Map for a feature", () => {
  it("keeps the files and the functions the steps point at, not everything in those files", () => {
    const ids = focusMapIds(sampleDoc(), ["f1"], graph).sort();
    expect(ids).toEqual(["file:server/open.ts", "file:src/Open.tsx", "fn:handler", "fn:onClick"]);
  });
});
