import { describe, expect, it } from "vitest";
import { readFeatureTrace } from "@sync-rate/schema/maps";
import { sampleDoc, sampleGraph } from "../test/fixtures";
import {
  buildTraceAskContext, confidenceOf, featureGaps, focusMapIds, kindMark, stepIsGap, touchChain, touchDirection,
  touchGaps, traceCounts, traceCoverage, traceFocus, traceKinds,
} from "./srTrace";

describe("srTrace helpers", () => {
  const doc = sampleDoc();
  it("kind marks carry a glyph and badge classes, with a fallback", () => {
    expect(kindMark("ui").glyph).toBe("▣");
    expect(kindMark("ui").chip).toContain("sky");
    expect(kindMark("nope").label).toBeTruthy();
  });
  it("orders a touchpoint's chain by link order", () => {
    expect(touchChain(doc, doc.touchpoints[0]).map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(touchChain(doc, doc.touchpoints[2])).toEqual([]);
  });
  it("degrades when direction / confidence are absent", () => {
    expect(touchDirection(doc.touchpoints[0])).toBe("input");
    expect(touchDirection(doc.touchpoints[1])).toBeNull();
    expect(confidenceOf(undefined)).toBeNull();
    expect(confidenceOf("high")).toBe("high");
    expect(confidenceOf("weird")).toBeNull();
  });
  it("finds gaps from the flag or the gap role", () => {
    expect(stepIsGap(doc.steps[2])).toBe(true);
    expect(stepIsGap({ role: "gap" })).toBe(true);
    expect(stepIsGap(doc.steps[0])).toBe(false);
    expect(touchGaps(doc, doc.touchpoints[0])).toBe(1);
    expect(featureGaps(doc, doc.features[0])).toBe(1);
    expect(featureGaps(doc, doc.features[1])).toBe(1); // t3: no steps and no evidence counts as one gap;
  });
  it("counts and lists kinds", () => {
    const c = traceCounts(doc);
    expect([c.features, c.touchpoints, c.steps, c.gaps]).toEqual([2, 3, 3, 2]);
    expect(traceKinds(doc).sort()).toEqual(["api", "cli", "ui"]);
  });
  it("focus gathers chains, files and gaps for features and touchpoints", () => {
    const f = traceFocus(doc, ["f1"]);
    expect(f.chains.map((c) => c.touchpoint.id)).toEqual(["t1", "t2"]);
    expect(f.gaps).toBe(1);
    expect(f.files.map((x) => x.file)).toContain("src/Open.tsx");
    expect(traceFocus(doc, ["t3"]).chains).toHaveLength(1);
    expect(focusMapIds(doc, ["f1"], sampleGraph()).sort()).toEqual(["file:server/open.ts", "file:src/Open.tsx"]);
  });
  it("coverage compares files against the Code Map", () => {
    const r = traceCoverage(doc, sampleGraph());
    expect(r.files).toMatchObject({ total: 3, covered: 2 });
    expect(r.uncovered.map((u) => u.file)).toEqual(["src/Other.ts"]);
    expect(r.gapItems.map((g) => g.id)).toEqual(["t1", "t3"]);
    expect(r.pct).toBe(67);
    expect(traceCoverage(doc, null).files.pct).toBeNull();
  });
  it("ask context lists traces, GAP lines, files and the question", () => {
    const text = buildTraceAskContext(doc, ["t1"], "What happens next?");
    expect(text).toContain("Feature Trace context from Sync Rate");
    expect(text).toContain("Open existing");
    expect(text).toContain("GAP");
    expect(text).toContain("dynamic dispatch");
    expect(text).toContain("src/Open.tsx:12");
    expect(text).toContain("Question: What happens next?");
  });
  it("schema reader keeps the optional fields and still accepts old docs", () => {
    const round = readFeatureTrace(JSON.parse(JSON.stringify(doc)));
    expect(round?.touchpoints[0].direction).toBe("input");
    expect(round?.steps[2].gap).toBe(true);
    expect(round?.steps[2].gapReason).toBe("dynamic dispatch");
    const old = sampleDoc();
    old.touchpoints.forEach((t) => { delete t.direction; delete t.confidence; });
    const parsed = readFeatureTrace(JSON.parse(JSON.stringify(old)));
    expect(parsed?.touchpoints[0].direction).toBeUndefined();
  });
});
