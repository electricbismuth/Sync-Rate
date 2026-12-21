import { describe, expect, it } from "vitest";
import { sampleJob } from "../test/fixtures";
import { traceSyncState } from "./srTraceSync";

describe("traceSyncState", () => {
  it("is idle without a job", () => expect(traceSyncState(null)).toEqual({ kind: "idle" }));
  it("reports a running job with the last log lines", () => {
    const s = traceSyncState(sampleJob());
    expect(s).toMatchObject({ kind: "running", phase: "feature-trace", lines: ["reading", "writing"] });
  });
  it("reports done and failed", () => {
    const done = sampleJob({ status: "done", phases: [{ id: "feature-trace", label: "Feature Trace", status: "done", message: "ok" }] as never });
    expect(traceSyncState(done)).toMatchObject({ kind: "done", message: "ok" });
    const failed = sampleJob({ status: "failed", error: "boom", phases: [{ id: "feature-trace", label: "Feature Trace", status: "failed" }] as never });
    expect(traceSyncState(failed)).toMatchObject({ kind: "failed", message: "boom" });
  });
  it("ignores an ended job that never reached the trace phase", () => {
    const j = sampleJob({ status: "done", phases: [{ id: "code-map", label: "Code Map", status: "done" }] as never });
    expect(traceSyncState(j)).toEqual({ kind: "idle" });
  });
});
