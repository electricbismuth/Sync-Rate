import { describe, expect, it } from "vitest";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { builtInTour } from "./srTour";

const node = (id: string, type: string, name: string, extra: Record<string, unknown> = {}) =>
  ({ id, type, name, summary: "", tags: [], complexity: "simple", ...extra }) as KnowledgeGraph["nodes"][number];
const edge = (source: string, target: string, type: string) =>
  ({ source, target, type, direction: "forward", weight: 1 }) as KnowledgeGraph["edges"][number];

const graph: KnowledgeGraph = {
  version: "1.0.0",
  project: { name: "brick-star", languages: ["javascript"], frameworks: [], description: "", analyzedAt: "", gitCommitHash: "" },
  nodes: [
    node("file:main.js", "file", "main.js", { filePath: "main.js" }),
    node("file:game.js", "file", "game.js", { filePath: "game.js", summary: "Game state and loop." }),
    node("file:render.js", "file", "render.js", { filePath: "render.js" }),
    node("fn:createGame", "function", "createGame", { filePath: "game.js" }),
    node("fn:render", "function", "render", { filePath: "render.js" }),
  ],
  edges: [
    edge("file:main.js", "file:game.js", "imports"),
    edge("file:game.js", "file:render.js", "imports"),
    edge("file:game.js", "fn:createGame", "contains"),
    edge("file:render.js", "fn:render", "contains"),
    edge("fn:createGame", "fn:render", "calls"),
  ],
  layers: [],
  tour: [],
};

describe("built-in guided tour", () => {
  it("starts at the entry file and follows its imports", () => {
    const steps = builtInTour(graph, null);
    expect(steps[0]?.title).toBe("Welcome to brick-star");
    expect(steps[1]?.nodeIds[0]).toBe("file:main.js");
    expect(steps.map((s) => s.nodeIds[0])).toEqual(expect.arrayContaining(["file:game.js", "file:render.js"]));
    expect(steps.find((s) => s.nodeIds[0] === "file:game.js")?.description).toContain("createGame");
    expect(steps.at(-1)?.nodeIds).toEqual(["fn:render"]);
    expect(steps.map((s) => s.order)).toEqual(steps.map((_, i) => i + 1));
  });

  it("uses Flows for the story when they exist", () => {
    const domain: KnowledgeGraph = {
      ...graph,
      nodes: [node("flow:play", "flow", "Play a round", { summary: "Bounce the ball." }), node("step:loop", "step", "Loop")],
      edges: [edge("flow:play", "step:loop", "flow_step"), edge("step:loop", "file:render.js", "depends_on")],
    };
    const steps = builtInTour(graph, domain);
    const flow = steps.find((s) => s.title === "Play a round");
    expect(flow?.description).toBe("Bounce the ball.");
    expect(flow?.nodeIds).toEqual(["file:render.js"]);
  });

  it("is empty without a Code Map", () => {
    expect(builtInTour(null, null)).toEqual([]);
  });
});
