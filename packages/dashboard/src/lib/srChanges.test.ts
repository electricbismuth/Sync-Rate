import { describe, expect, it } from "vitest";
import { applyChange, changeMarks, withProposals, type ChangeRecord } from "@sync-rate/schema/changes";
import type { ArchitectureDoc } from "@sync-rate/schema/maps";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { sampleDoc } from "../test/fixtures";
import { ancestorsOf, buildCodeTree, buildFlowTree, liftEdges, visibleIds } from "./srCodeTree";

function change(over: Partial<ChangeRecord>): ChangeRecord {
  return {
    id: "c1",
    view: "code-map",
    op: "modify",
    nodeId: "n",
    label: "n",
    note: "",
    status: "proposed",
    source: "agent",
    createdAt: "",
    updatedAt: "",
    ...over,
  };
}

const node = (id: string, type: string, name: string, extra: Record<string, unknown> = {}) => ({ id, type, name, summary: "", tags: [], complexity: "simple", ...extra });

function codeGraph(): KnowledgeGraph {
  return {
    version: "1",
    project: { name: "Demo", languages: [], frameworks: [], description: "", analyzedAt: "", gitCommitHash: "" },
    nodes: [
      node("file:src/a.ts", "file", "a.ts", { filePath: "src/a.ts" }),
      node("file:src/b.ts", "file", "b.ts", { filePath: "src/b.ts" }),
      node("file:lib/c.ts", "file", "c.ts", { filePath: "lib/c.ts" }),
      node("class:A", "class", "A"),
      node("fn:A.run", "function", "A.run"),
      node("var:x", "variable", "x"),
      node("fn:helper", "function", "helper"),
    ],
    edges: [
      { source: "file:src/a.ts", target: "class:A", type: "contains", direction: "forward", weight: 1 },
      { source: "class:A", target: "fn:A.run", type: "contains", direction: "forward", weight: 1 },
      { source: "fn:A.run", target: "var:x", type: "contains", direction: "forward", weight: 1 },
      { source: "file:lib/c.ts", target: "fn:helper", type: "contains", direction: "forward", weight: 1 },
      { source: "fn:A.run", target: "fn:helper", type: "calls", direction: "forward", weight: 1 },
      { source: "file:src/a.ts", target: "file:src/b.ts", type: "imports", direction: "forward", weight: 1 },
    ],
    layers: [
      { id: "src", name: "App", description: "", nodeIds: ["file:src/a.ts", "file:src/b.ts"] },
      { id: "lib", name: "Library", description: "", nodeIds: ["file:lib/c.ts"] },
    ],
    tour: [],
  } as unknown as KnowledgeGraph;
}

describe("change model", () => {
  it("applies and reverts a modify", () => {
    const doc = sampleDoc();
    const c = change({ view: "feature-trace", nodeId: "f1", itemKind: "feature", field: "summary", before: doc.features[0].summary, after: "New text" });
    expect(applyChange("feature-trace", doc, c)).toBe(true);
    expect(doc.features[0].summary).toBe("New text");
    applyChange("feature-trace", doc, c, "revert");
    expect(doc.features[0].summary).toBe("Pick a folder and open it");
  });

  it("removes a touchpoint with its links and restores it", () => {
    const doc = sampleDoc();
    const c = change({ view: "feature-trace", op: "remove", nodeId: "t1", itemKind: "touchpoint" });
    applyChange("feature-trace", doc, c);
    expect(doc.touchpoints.some((t) => t.id === "t1")).toBe(false);
    expect(doc.features[0].touchpointIds).not.toContain("t1");
    expect(doc.links.some((l) => l.touchpointId === "t1")).toBe(false);
    applyChange("feature-trace", doc, c, "revert");
    expect(doc.touchpoints.some((t) => t.id === "t1")).toBe(true);
    expect(doc.features[0].touchpointIds).toContain("t1");
    expect(doc.links.filter((l) => l.touchpointId === "t1")).toHaveLength(3);
  });

  it("overlays proposed adds on a copy and marks them", () => {
    const graph = codeGraph();
    const add = change({ op: "add", nodeId: "fn:new", parentId: "file:src/b.ts", item: { type: "function", name: "save" } });
    const shown = withProposals("code-map", graph, [add]);
    expect(graph.nodes.some((n) => n.id === "fn:new")).toBe(false);
    expect(shown?.nodes.find((n) => n.id === "fn:new")?.filePath).toBe("src/b.ts");
    expect(shown?.edges.some((e) => e.source === "file:src/b.ts" && e.target === "fn:new" && e.type === "contains")).toBe(true);
    expect(changeMarks([add], "code-map").get("fn:new")?.op).toBe("add");
  });

  it("shows proposed adds on an empty new project with no saved map", () => {
    const add = change({
      view: "architecture",
      op: "add",
      nodeId: "container:sim",
      itemKind: "container",
      label: "Sim",
      item: { name: "Sim", purpose: "runs the game", zoneId: "zone:client" },
    });
    const zone = change({
      view: "architecture",
      op: "add",
      nodeId: "zone:client",
      itemKind: "zone",
      label: "Client",
      item: { name: "Client", kind: "user-devices" },
    });
    expect(withProposals("architecture", null, [])).toBeNull();
    const shown = withProposals("architecture", null, [zone, add], "towerdefense") as ArchitectureDoc | null;
    expect(shown?.zones.some((z: { id: string }) => z.id === "zone:client")).toBe(true);
    expect(shown?.containers.some((c: { id: string }) => c.id === "container:sim")).toBe(true);
  });
});

describe("code tree", () => {
  it("groups files under layers and nests symbols", () => {
    const tree = buildCodeTree(codeGraph(), null);
    expect(tree.roots).toEqual(["group:layer:src", "group:layer:lib"]);
    expect(ancestorsOf(tree, "var:x")).toEqual(["group:layer:src", "file:src/a.ts", "class:A", "fn:A.run"]);
    expect(visibleIds(tree, new Set())).toEqual(tree.roots);
    expect(visibleIds(tree, new Set(["group:layer:src"]))).toEqual(["group:layer:src", "file:src/a.ts", "file:src/b.ts", "group:layer:lib"]);
  });

  it("uses Flows domains when files are linked to them", () => {
    const domains = {
      ...codeGraph(),
      nodes: [node("d1", "domain", "Billing"), node("fl1", "flow", "Pay"), node("st1", "step", "Charge")],
      edges: [
        { source: "d1", target: "fl1", type: "contains_flow", direction: "forward", weight: 1 },
        { source: "fl1", target: "st1", type: "flow_step", direction: "forward", weight: 1 },
        { source: "st1", target: "file:lib/c.ts", type: "depends_on", direction: "forward", weight: 1 },
      ],
    } as unknown as KnowledgeGraph;
    const tree = buildCodeTree(codeGraph(), domains);
    expect(tree.items.get("file:lib/c.ts")?.parent).toBe("group:domain:d1");
    expect(tree.items.get("group:domain:d1")?.label).toBe("Billing");
    const flows = buildFlowTree(domains);
    expect(flows.roots).toEqual(["d1"]);
    expect(ancestorsOf(flows, "st1")).toEqual(["d1", "fl1"]);
  });

  it("lifts hidden links to the visible groups", () => {
    const graph = codeGraph();
    const tree = buildCodeTree(graph, null);
    const lifted = liftEdges(tree, graph.edges, new Set(tree.roots));
    expect(lifted).toEqual([{ source: "group:layer:src", target: "group:layer:lib", count: 1, types: ["calls"] }]);
  });
});
