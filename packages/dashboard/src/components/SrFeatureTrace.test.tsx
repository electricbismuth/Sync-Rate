import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { sampleDoc, sampleGraph, sampleJob } from "../test/fixtures";
import { useSyncRateStore } from "../syncRateStore";
import { ConfidenceDot, DirectionMark, KindBadge } from "./SrTraceBits";
import SrFeaturePane from "./SrFeaturePane";
import SrFeatureTraceView from "./SrFeatureTraceView";
import SrTraceAskDialog from "./SrTraceAskDialog";
import SrTraceCoverage from "./SrTraceCoverage";
import SrTraceSyncStatus from "./SrTraceSyncStatus";

function reset(extra: Record<string, unknown> = {}) {
  // renderToStaticMarkup reads zustand's *initial* state (server snapshot), so patch that object too.
  const patch = {
    featureTrace: sampleDoc(),
    graph: sampleGraph(),
    syncJob: null,
    selectedTraceItemId: null,
    expandedFeatures: [],
    traceSelection: [],
    traceFocusIds: null,
    traceAskIds: null,
    ...extra,
  };
  Object.assign(useSyncRateStore.getInitialState() as object, patch);
  useSyncRateStore.setState(patch as never);
}

describe("Feature Trace components (static render)", () => {
  beforeEach(() => reset());

  it("renders feature cards, counts, coverage badge and filter controls", () => {
    const html = renderToStaticMarkup(<SrFeatureTraceView />);
    for (const id of ["feature-trace-view", "ft-feature-f1", "ft-feature-f2", "ft-select-f1", "ft-focus-f1", "ft-toggle-f1", "ft-search", "ft-expand-all", "ft-collapse-all", "ft-regenerate", "coverage-badge", "ft-kind-filter-ui"]) {
      expect(html).toContain(`data-testid="${id}"`);
    }
    expect(html).toContain("2 features · 3 touchpoints · 3 steps · 2 gaps");
    expect(html).toContain('data-testid="ft-gaps"');
    expect(html).not.toContain('data-testid="ft-touchpoint-t1"'); // collapsed by default
  });

  it("shows touchpoint rows with badges, direction and confidence once expanded", () => {
    reset({ expandedFeatures: ["f1"] });
    const html = renderToStaticMarkup(<SrFeatureTraceView />);
    expect(html).toContain('data-testid="ft-touchpoint-t1"');
    expect(html).toContain('data-testid="ft-touchpoint-t2"');
    expect(html).toContain('data-testid="ft-kind-ui"');
    expect(html).toContain('data-testid="ft-direction"');
    expect(html).toContain('data-testid="ft-confidence"');
    expect(html).toContain('data-testid="ft-select-t1"');
  });

  it("shows selection controls only when something is selected", () => {
    expect(renderToStaticMarkup(<SrFeatureTraceView />)).not.toContain("ft-ask-open");
    reset({ traceSelection: ["t1", "f2"] });
    const html = renderToStaticMarkup(<SrFeatureTraceView />);
    expect(html).toContain('data-testid="ft-ask-open"');
    expect(html).toContain('data-testid="ft-focus-selection"');
    expect(html).toContain("2 selected");
  });

  it("renders the focus view with ordered steps and a gap marker", () => {
    reset({ traceFocusIds: ["t1"] });
    const html = renderToStaticMarkup(<SrFeatureTraceView />);
    expect(html).toContain('data-testid="ft-focus"');
    expect(html).toContain('data-testid="ft-step-s1"');
    expect(html).toContain('data-testid="ft-step-s3"');
    expect(html).toContain("⚠ Unknown link");
    expect(html).toContain('data-testid="ft-focus-ask"');
  });

  it("renders the empty state with a build button when there is no trace", () => {
    reset({ featureTrace: null });
    const html = renderToStaticMarkup(<SrFeatureTraceView />);
    expect(html).toContain('data-testid="ft-empty"');
    expect(html).toContain('data-testid="ft-generate"');
  });

  it("degrades: no direction or confidence means no marks", () => {
    expect(renderToStaticMarkup(<DirectionMark direction={null} />)).toBe("");
    expect(renderToStaticMarkup(<ConfidenceDot confidence={undefined} />)).toBe("");
    expect(renderToStaticMarkup(<KindBadge kind="ui" />)).toContain("ft-kind-ui");
  });

  it("status bar follows the sync job", () => {
    expect(renderToStaticMarkup(<SrTraceSyncStatus />)).toBe("");
    reset({ syncJob: sampleJob() });
    const running = renderToStaticMarkup(<SrTraceSyncStatus />);
    expect(running).toContain('data-testid="ft-generate-status"');
    expect(running).toContain('data-testid="ft-generate-stop"');
    expect(running).toContain("writing");
  });

  it("coverage badge shows the percentage", () => {
    expect(renderToStaticMarkup(<SrTraceCoverage />)).toContain("Coverage 67%");
  });

  it("info pane switches between overview, feature, touchpoint and step", () => {
    expect(renderToStaticMarkup(<SrFeaturePane />)).toContain("ft-info-overview");
    reset({ selectedTraceItemId: "f1" });
    expect(renderToStaticMarkup(<SrFeaturePane />)).toContain("ft-info-feature");
    reset({ selectedTraceItemId: "t1" });
    const tp = renderToStaticMarkup(<SrFeaturePane />);
    expect(tp).toContain("ft-info-touchpoint");
    expect(tp).toContain("src/Open.tsx:12");
    reset({ selectedTraceItemId: "s3" });
    const step = renderToStaticMarkup(<SrFeaturePane />);
    expect(step).toContain("ft-info-step");
    expect(step).toContain("dynamic dispatch");
  });

  it("ask dialog shows the built context and the send button", () => {
    reset({ traceAskIds: ["t1"] });
    const html = renderToStaticMarkup(<SrTraceAskDialog />);
    expect(html).toContain('data-testid="ft-ask-dialog"');
    expect(html).toContain('data-testid="ft-ask-task"');
    expect(html).toContain("Feature Trace context from Sync Rate");
    expect(html).toContain('data-testid="ft-ask-send"');
    reset({ traceAskIds: null });
    expect(renderToStaticMarkup(<SrTraceAskDialog />)).toBe("");
  });
});

describe("source contracts", () => {
  const read = (f: string) => readFileSync(path.join(__dirname, f), "utf8");
  it("double-click focuses, Rebuild uses the existing sync job, Ask hands off to SrAskChat via seedAsk", () => {
    const view = read("SrFeatureTraceView.tsx");
    expect(view).toContain("onDoubleClick");
    expect(view).toContain('phases: ["feature-trace"]');
    expect(read("SrTraceAskDialog.tsx")).toContain("seedAsk(context)");
    expect(read("SrTraceSyncStatus.tsx")).toContain("stopSyncJob");
  });
});
