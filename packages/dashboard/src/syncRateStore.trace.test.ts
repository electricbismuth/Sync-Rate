import { beforeEach, describe, expect, it } from "vitest";
import { sampleDoc } from "./test/fixtures";
import { useSyncRateStore } from "./syncRateStore";

const st = () => useSyncRateStore.getState();

describe("Feature Trace store actions", () => {
  beforeEach(() => {
    useSyncRateStore.setState({
      featureTrace: sampleDoc(),
      selectedTraceItemId: null,
      expandedFeatures: [],
      traceSelection: [],
      traceFocusIds: null,
      traceAskIds: null,
      askSeed: null,
      view: "feature-trace",
    });
  });

  it("selecting a touchpoint also selects its feature", () => {
    st().selectTraceItem("t1");
    expect(st().selectedTraceItemId).toBe("t1");
    expect(st().traceFeatureId).toBe("f1");
  });
  it("toggles expanded features and expands all", () => {
    st().toggleFeatureExpanded("f1");
    expect(st().expandedFeatures).toEqual(["f1"]);
    st().toggleFeatureExpanded("f1");
    expect(st().expandedFeatures).toEqual([]);
    st().setExpandedFeatures(["f1", "f2"]);
    expect(st().expandedFeatures).toEqual(["f1", "f2"]);
  });
  it("multi-select toggles and clears", () => {
    st().toggleTraceSelection("t1");
    st().toggleTraceSelection("f2");
    expect(st().traceSelection).toEqual(["t1", "f2"]);
    st().toggleTraceSelection("t1");
    expect(st().traceSelection).toEqual(["f2"]);
    st().clearTraceSelection();
    expect(st().traceSelection).toEqual([]);
  });
  it("focus sets the focus ids and null leaves focus", () => {
    st().focusTrace(["t1", "t2"]);
    expect(st().traceFocusIds).toEqual(["t1", "t2"]);
    expect(st().view).toBe("feature-trace");
    st().focusTrace(null);
    expect(st().traceFocusIds).toBeNull();
  });
  it("Ask opens the dialog, and seeding the Ask chat switches to the agent view", () => {
    st().openTraceAsk(["t1"]);
    expect(st().traceAskIds).toEqual(["t1"]);
    st().openTraceAsk(null);
    expect(st().traceAskIds).toBeNull();
    st().seedAsk("context text");
    expect(st().askSeed?.text).toBe("context text");
    expect(st().view).toBe("agent");
  });
});
