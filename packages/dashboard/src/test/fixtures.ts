import type { FeatureTraceDoc } from "@sync-rate/schema/maps";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import type { SyncJobInfo } from "../lib/syncRateApi";

export function sampleDoc(): FeatureTraceDoc {
  return {
    version: "1",
    kind: "feature-trace",
    projectName: "Demo",
    summary: "Demo summary",
    features: [
      { id: "f1", name: "Open project", summary: "Pick a folder and open it", touchpointIds: ["t1", "t2"], flowIds: [], confidence: "high" },
      { id: "f2", name: "Sync up", summary: "Rebuild the graphs", touchpointIds: ["t3"], flowIds: [], confidence: "" },
    ],
    touchpoints: [
      { id: "t1", featureId: "f1", kind: "ui", subKind: "button", label: "Open existing", summary: "Button", evidence: [{ file: "src/Open.tsx", line: 12 }], direction: "input", confidence: "high" },
      { id: "t2", featureId: "f1", kind: "api", subKind: "route", label: "POST /open", summary: "Route", evidence: [{ file: "server/open.ts", line: 3 }] },
      { id: "t3", featureId: "f2", kind: "cli", subKind: "", label: "sync-rate sync", summary: "CLI", evidence: [] },
    ],
    steps: [
      { id: "s1", label: "onClick", summary: "", file: "src/Open.tsx", line: 12, role: "entry" },
      { id: "s2", label: "handler", summary: "", file: "server/open.ts", line: 3, role: "handler", confidence: "medium" },
      { id: "s3", label: "Unknown link", summary: "", file: "", role: "gap", gap: true, gapReason: "dynamic dispatch" },
    ],
    links: [
      { source: "t1", target: "s1", type: "calls", order: 1, touchpointId: "t1" },
      { source: "s1", target: "s2", type: "calls", order: 2, touchpointId: "t1" },
      { source: "s2", target: "s3", type: "calls", order: 3, touchpointId: "t1" },
    ],
  };
}

export function sampleGraph(): KnowledgeGraph {
  const node = (file: string) => ({ id: `file:${file}`, type: "file", name: file.split("/").pop()!, filePath: file, summary: "", tags: [], complexity: "simple" });
  return { nodes: [node("src/Open.tsx"), node("server/open.ts"), node("src/Other.ts")], edges: [] } as unknown as KnowledgeGraph;
}

export function sampleJob(over: Partial<SyncJobInfo> = {}): SyncJobInfo {
  return {
    id: "job1",
    projectRoot: "/p",
    projectId: "p",
    dataDir: "/d",
    provider: "x",
    model: "m",
    access: "read-only",
    status: "running",
    phases: [{ id: "feature-trace", label: "Feature Trace", status: "running", startedAt: "2026-01-01T00:00:00Z" }],
    log: [
      { at: "2026-01-01T00:00:01Z", phase: "feature-trace", kind: "info", text: "reading" },
      { at: "2026-01-01T00:00:02Z", phase: "feature-trace", kind: "info", text: "writing" },
    ],
    createdAt: "2026-01-01T00:00:00Z",
    updatedKinds: [],
    ...over,
  } as unknown as SyncJobInfo;
}
