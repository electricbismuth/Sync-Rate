import type { DataFlowFunction, DataFlowGraph } from "@sync-rate/schema/dataflow";
import type { FeatureTraceDoc, TraceFeature, TraceStep, TraceTouchpoint } from "@sync-rate/schema/maps";
import type { KnowledgeGraph } from "@sync-rate/schema/types";

export interface KindMark {
  kind: string;
  label: string;
  mark: string;
  /** One-character icon drawn in the kind badge. */
  glyph: string;
  chip: string;
}

/** Kind badges for Feature Trace touchpoints (glyph + chip colour per kind). */
const KINDS: Record<string, KindMark> = {
  ui: { kind: "ui", label: "UI", mark: "UI", glyph: "▣", chip: "bg-sky-400/15 text-sky-300 border-sky-400/30" },
  input: { kind: "input", label: "Input", mark: "IN", glyph: "✋", chip: "bg-orange-400/15 text-orange-200 border-orange-400/30" },
  config: { kind: "config", label: "Config", mark: "CF", glyph: "⚙︎", chip: "bg-fuchsia-400/15 text-fuchsia-200 border-fuchsia-400/30" },
  cli: { kind: "cli", label: "Command", mark: "CL", glyph: "›_", chip: "bg-zinc-400/15 text-zinc-200 border-zinc-400/30" },
  code: { kind: "code", label: "Code", mark: "CD", glyph: "{ }", chip: "bg-emerald-400/15 text-emerald-200 border-emerald-400/30" },
  api: { kind: "api", label: "API", mark: "AP", glyph: "⇆", chip: "bg-emerald-400/15 text-emerald-200 border-emerald-400/30" },
  data: { kind: "data", label: "Data", mark: "DA", glyph: "▤", chip: "bg-lime-400/15 text-lime-200 border-lime-400/30" },
  hw: { kind: "hw", label: "Hardware", mark: "HW", glyph: "⌁", chip: "bg-amber-400/15 text-amber-200 border-amber-400/30" },
  cloud: { kind: "cloud", label: "Cloud", mark: "CLD", glyph: "☁", chip: "bg-violet-400/15 text-violet-200 border-violet-400/30" },
  schedule: { kind: "schedule", label: "Schedule", mark: "SC", glyph: "⏱", chip: "bg-teal-400/15 text-teal-200 border-teal-400/30" },
  notification: { kind: "notification", label: "Notice", mark: "NT", glyph: "✉", chip: "bg-pink-400/15 text-pink-200 border-pink-400/30" },
  other: { kind: "other", label: "Other", mark: "•", glyph: "•", chip: "bg-elevated text-text-secondary border-border-subtle" },
};

const CODE_TYPES = new Set(["file", "function", "class", "module", "code"]);

export function kindMark(kind: string): KindMark {
  return KINDS[kind] ?? { kind, label: kind || "Other", mark: (kind || "?").slice(0, 2).toUpperCase(), glyph: KINDS.other.glyph, chip: KINDS.other.chip };
}

export function touchesOf(doc: FeatureTraceDoc, feature: TraceFeature): TraceTouchpoint[] {
  const ids = new Set(feature.touchpointIds);
  return doc.touchpoints.filter((item) => item.featureId === feature.id || ids.has(item.id));
}

export function touchChain(doc: FeatureTraceDoc, touch: TraceTouchpoint): TraceStep[] {
  return doc.links
    .filter((link) => link.touchpointId === touch.id || link.source === touch.id)
    .sort((a, b) => a.order - b.order)
    .map((link) => doc.steps.find((step) => step.id === link.target))
    .filter((step): step is TraceStep => Boolean(step));
}

/** One left-to-right path. A touchpoint with no step still appears from its file evidence. */
export function featurePath(doc: FeatureTraceDoc, feature: TraceFeature): TraceStep[] {
  const out: TraceStep[] = [];
  for (const touch of touchesOf(doc, feature)) {
    const chain = touchChain(doc, touch);
    if (chain.length === 0 && touch.evidence[0]?.file) {
      out.push({
        id: touch.id,
        label: touch.label,
        summary: touch.summary,
        file: touch.evidence[0].file,
        line: touch.evidence[0].line,
        role: touch.kind,
      });
    }
    for (const step of chain) {
      if (out[out.length - 1]?.id !== step.id) out.push(step);
    }
  }
  return out;
}

export function linkLabel(doc: FeatureTraceDoc, from: TraceStep, to: TraceStep): string {
  const hit = doc.links.find(
    (link) =>
      (link.source === from.id && link.target === to.id) ||
      (link.source === to.id && link.target === from.id),
  );
  return hit?.type || "next";
}

function categoryOf(kind: string): string {
  if (CODE_TYPES.has(kind)) return "code";
  if (KINDS[kind]) return kind;
  return "other";
}

/** The category icon for a card comes from its touchpoints, preferring a real category over a graph type. */
export function featureKind(doc: FeatureTraceDoc, feature: TraceFeature): KindMark {
  const counts = new Map<string, number>();
  for (const touch of touchesOf(doc, feature)) {
    const kind = categoryOf(touch.kind);
    if (kind === "other" && CODE_TYPES.has(touch.kind) === false && touch.kind !== "other") continue;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  let best = "code";
  let n = 0;
  for (const [kind, count] of counts) {
    if (kind === "other") continue;
    if (count > n) {
      best = kind;
      n = count;
    }
  }
  if (n === 0) best = counts.has("other") ? "other" : "code";
  return kindMark(best);
}

export function featureFiles(doc: FeatureTraceDoc, feature: TraceFeature): string[] {
  const files: string[] = [];
  const add = (file: string) => {
    if (file && !files.includes(file)) files.push(file);
  };
  for (const step of featurePath(doc, feature)) add(step.file);
  for (const touch of touchesOf(doc, feature)) {
    for (const ev of touch.evidence) add(ev.file);
  }
  return files;
}

export function sameFile(a: string, b: string): boolean {
  const left = a.replace(/\\/g, "/").replace(/^\.\//, "");
  const right = b.replace(/\\/g, "/").replace(/^\.\//, "");
  return left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);
}

/** Code Map nodes that belong to this feature, so Focus can hide the rest. */
export function featureMapIds(doc: FeatureTraceDoc, feature: TraceFeature, graph: KnowledgeGraph | null): string[] {
  if (!graph) return [];
  const files = featureFiles(doc, feature);
  const ids: string[] = [];
  for (const node of graph.nodes) {
    const path = node.filePath ?? "";
    const fromId = node.id.startsWith("file:") ? node.id.slice(5) : "";
    if (files.some((file) => sameFile(file, path) || sameFile(file, fromId) || sameFile(file, node.name))) {
      ids.push(node.id);
    }
  }
  return ids;
}

export interface ListedFunction {
  id: string;
  name: string;
  filePath: string;
  line: number;
  signature: string;
  inputs: number;
  outputs: number;
  dataFlowId?: string;
}

function paramCount(params: string): number {
  const body = params.trim();
  if (!body) return 0;
  return body.split(",").filter((part) => part.trim()).length;
}

/** Function declarations and assigned functions in one source file. */
export function scanFunctions(file: string, text: string): ListedFunction[] {
  const decl = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/;
  const assigned = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\s*(?:[A-Za-z_$][\w$]*\s*)?\(([^)]*)\)/;
  const arrow = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>/;
  const out: ListedFunction[] = [];
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    const match = line.match(decl) ?? line.match(assigned) ?? line.match(arrow);
    if (!match) return;
    const name = match[1];
    const params = match[2] ?? "";
    const inputs = match[3] && !match[2] ? 1 : paramCount(params);
    out.push({
      id: `${file}:${name}:${index + 1}`,
      name,
      filePath: file,
      line: index + 1,
      signature: `${name}(${params})`,
      inputs,
      outputs: 1,
      dataFlowId: undefined,
    });
  });
  return out;
}

function fromDataFlow(fn: DataFlowFunction): ListedFunction {
  return {
    id: fn.id,
    name: fn.owner ? `${fn.owner}.${fn.name}` : fn.name,
    filePath: fn.filePath,
    line: fn.lineRange[0],
    signature: fn.signature || fn.name,
    inputs: fn.params.length,
    outputs: fn.returnVarId ? 1 : 0,
    dataFlowId: fn.id,
  };
}

/** Data-flow functions in these files, plus source functions the data-flow graph does not list. */
export function mergeFunctions(files: string[], scanned: ListedFunction[], dataFlow: DataFlowGraph | null): ListedFunction[] {
  const fromGraph = (dataFlow?.functions ?? [])
    .filter((fn) => files.some((file) => sameFile(file, fn.filePath)))
    .map(fromDataFlow);
  const names = new Set(fromGraph.map((fn) => `${fn.filePath}:${fn.name}`));
  const extra = scanned.filter((fn) => !names.has(`${fn.filePath}:${fn.name}`) && !fromGraph.some((row) => sameFile(row.filePath, fn.filePath) && row.name.endsWith(fn.name)));
  return [...fromGraph, ...extra];
}

// ── Direction, confidence and gaps (optional in the data; hidden when absent) ──

export type TraceDirection = "input" | "output" | "both";
export type TraceConfidence = "high" | "medium" | "low";

/** Which way a touchpoint works. Null when the data does not say. */
export function touchDirection(touch: Pick<TraceTouchpoint, "direction">): TraceDirection | null {
  const d = (touch.direction ?? "").trim().toLowerCase();
  if (d === "input" || d === "in") return "input";
  if (d === "output" || d === "out") return "output";
  if (d === "both" || d === "bidirectional" || d === "two-way") return "both";
  return null;
}

/** "high" | "medium" | "low" from the loose words an agent might write. Null when absent. */
export function confidenceOf(value: string | undefined): TraceConfidence | null {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return null;
  if (v === "high" || v === "confirmed" || v === "certain") return "high";
  if (v === "medium" || v === "likely" || v === "med") return "medium";
  if (v === "low" || v === "guess" || v === "unknown" || v === "unsure") return "low";
  return null;
}

export function stepIsGap(step: Pick<TraceStep, "gap" | "role">): boolean {
  return step.gap === true || step.role === "gap";
}

/** Chain breaks on one touchpoint: gap steps, plus "nothing traced and no evidence" as one gap. */
export function touchGaps(doc: FeatureTraceDoc, touch: TraceTouchpoint): number {
  const chain = touchChain(doc, touch);
  const broken = chain.filter(stepIsGap).length;
  return broken + (chain.length === 0 && touch.evidence.length === 0 ? 1 : 0);
}

export function featureGaps(doc: FeatureTraceDoc, feature: TraceFeature): number {
  return touchesOf(doc, feature).reduce((n, touch) => n + touchGaps(doc, touch), 0);
}

export function touchWhere(touch: TraceTouchpoint): string {
  const ev = touch.evidence[0];
  return ev?.file ? `${ev.file}${ev.line ? `:${ev.line}` : ""}` : "";
}

export function stepWhere(step: Pick<TraceStep, "file" | "line">): string {
  return step.file ? `${step.file}${step.line ? `:${step.line}` : ""}` : "";
}

export const ROLE_LABELS: Record<string, string> = {
  touchpoint: "touchpoint", component: "component", handler: "handler", state: "state", api: "API call",
  backend: "backend", service: "service", storage: "storage", pin: "pin", bus: "bus", driver: "driver",
  io: "read/write", logic: "app logic", output: "output", queue: "queue", job: "job", external: "external",
  config: "config", gap: "gap", function: "function", file: "file", other: "step",
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? (role || "step");
}

export interface TraceCounts {
  features: number;
  touchpoints: number;
  steps: number;
  gaps: number;
  byKind: Record<string, number>;
}

export function traceCounts(doc: FeatureTraceDoc): TraceCounts {
  const byKind: Record<string, number> = {};
  for (const touch of doc.touchpoints) byKind[touch.kind] = (byKind[touch.kind] ?? 0) + 1;
  return {
    features: doc.features.length,
    touchpoints: doc.touchpoints.length,
    steps: doc.steps.length,
    gaps: doc.touchpoints.reduce((n, touch) => n + touchGaps(doc, touch), 0),
    byKind,
  };
}

/** Touchpoint kinds that appear in the document, in a stable display order. */
export function traceKinds(doc: FeatureTraceDoc): string[] {
  const order = Object.keys(KINDS);
  const seen = new Set(doc.touchpoints.map((touch) => touch.kind));
  return [...seen].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
}

// ── Focus: everything behind the selected features / touchpoints / steps ──

export interface TraceChain {
  touchpoint: TraceTouchpoint;
  steps: TraceStep[];
  gaps: number;
}

export interface TraceFocus {
  chains: TraceChain[];
  files: Array<{ file: string; line?: number }>;
  steps: number;
  gaps: number;
}

export function touchpointsForIds(doc: FeatureTraceDoc, ids: string[]): TraceTouchpoint[] {
  const out: TraceTouchpoint[] = [];
  const add = (touch: TraceTouchpoint) => {
    if (!out.some((item) => item.id === touch.id)) out.push(touch);
  };
  for (const id of ids) {
    const feature = doc.features.find((item) => item.id === id);
    if (feature) {
      touchesOf(doc, feature).forEach(add);
      continue;
    }
    const touch = doc.touchpoints.find((item) => item.id === id);
    if (touch) {
      add(touch);
      continue;
    }
    // A step: every touchpoint whose chain passes through it.
    if (doc.steps.some((item) => item.id === id)) {
      doc.touchpoints.filter((item) => touchChain(doc, item).some((step) => step.id === id)).forEach(add);
    }
  }
  return out;
}

export function traceFocus(doc: FeatureTraceDoc, ids: string[]): TraceFocus {
  const chains = touchpointsForIds(doc, ids).map((touchpoint) => {
    const steps = touchChain(doc, touchpoint);
    return { touchpoint, steps, gaps: touchGaps(doc, touchpoint) };
  });
  const files: TraceFocus["files"] = [];
  const addFile = (file: string, line?: number) => {
    if (file && !files.some((item) => item.file === file && item.line === line)) files.push({ file, line });
  };
  for (const chain of chains) {
    for (const ev of chain.touchpoint.evidence) addFile(ev.file, ev.line);
    for (const step of chain.steps) addFile(step.file, step.line);
  }
  return {
    chains,
    files,
    steps: chains.reduce((n, chain) => n + chain.steps.length, 0),
    gaps: chains.reduce((n, chain) => n + chain.gaps, 0),
  };
}

/**
 * Code Map node ids behind a set of ids: each file named by a step or evidence, plus the
 * innermost function or class at that line (or named like the step), not the whole file.
 */
export function focusMapIds(doc: FeatureTraceDoc, ids: string[], graph: KnowledgeGraph | null): string[] {
  if (!graph) return [];
  const focus = traceFocus(doc, ids);
  const stepNames = new Map<string, string[]>();
  for (const chain of focus.chains) {
    for (const step of chain.steps) {
      if (!step.file) continue;
      const name = step.label.replace(/\(.*$/, "").split(/[.\s]/).pop() ?? "";
      if (name) stepNames.set(step.file, [...(stepNames.get(step.file) ?? []), name]);
    }
  }
  const out = new Set<string>();
  for (const { file, line } of focus.files) {
    const fileNode = graph.nodes.find((n) => n.type === "file" && (sameFile(file, n.filePath ?? "") || sameFile(file, n.id.slice(5))));
    if (!fileNode) continue;
    out.add(fileNode.id);
    const inFile = graph.nodes.filter((n) => (n.type === "function" || n.type === "class") && n.filePath && sameFile(file, n.filePath));
    let best: (typeof inFile)[number] | undefined;
    if (line != null) {
      for (const n of inFile) {
        if (!n.lineRange || line < n.lineRange[0] || line > n.lineRange[1]) continue;
        if (!best || n.lineRange[1] - n.lineRange[0] < best.lineRange![1] - best.lineRange![0]) best = n;
      }
    }
    if (best) out.add(best.id);
    for (const name of stepNames.get(file) ?? []) {
      const named = inFile.find((n) => n.name === name || n.name.endsWith(`.${name}`));
      if (named) out.add(named.id);
    }
  }
  return [...out];
}

export function focusTitle(doc: FeatureTraceDoc, ids: string[]): string {
  if (ids.length !== 1) return `${ids.length} selected items`;
  const id = ids[0];
  return doc.features.find((f) => f.id === id)?.name
    ?? doc.touchpoints.find((t) => t.id === id)?.label
    ?? doc.steps.find((s) => s.id === id)?.label
    ?? id;
}

// ── Coverage: how much of the Code Map the Feature Trace reaches ──

export interface TraceCoverage {
  files: { total: number; covered: number; pct: number | null };
  features: { total: number; traced: number; pct: number };
  touchpoints: { total: number; traced: number; pct: number };
  /** Code Map files no feature mentions. */
  uncovered: Array<{ file: string; name: string }>;
  covered: Array<{ file: string; name: string; features: string[] }>;
  /** Touchpoints whose chain breaks, with how many gaps. */
  gapItems: Array<{ id: string; label: string; featureId: string; gaps: number }>;
  /** Overall figure for the badge: files when a Code Map is loaded, else touchpoints. */
  pct: number;
}

const pctOf = (n: number, total: number) => (total === 0 ? 100 : Math.round((n / total) * 100));

export function traceCoverage(doc: FeatureTraceDoc, graph: KnowledgeGraph | null): TraceCoverage {
  const featureOfFile = new Map<string, Set<string>>();
  const note = (file: string, featureName: string) => {
    if (!file) return;
    const key = file.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!featureOfFile.has(key)) featureOfFile.set(key, new Set());
    featureOfFile.get(key)!.add(featureName);
  };
  for (const feature of doc.features) {
    for (const file of featureFiles(doc, feature)) note(file, feature.name);
  }
  const fileNodes = (graph?.nodes ?? []).filter((node) => node.type === "file" && (node.filePath || node.id.startsWith("file:")));
  const covered: TraceCoverage["covered"] = [];
  const uncovered: TraceCoverage["uncovered"] = [];
  for (const node of fileNodes) {
    const file = node.filePath || node.id.slice(5);
    const hits = new Set<string>();
    for (const [traced, names] of featureOfFile) {
      if (sameFile(traced, file)) names.forEach((n) => hits.add(n));
    }
    if (hits.size) covered.push({ file, name: node.name, features: [...hits] });
    else uncovered.push({ file, name: node.name });
  }
  const tracedTouches = doc.touchpoints.filter((touch) => touchChain(doc, touch).length > 0 || touch.evidence.length > 0).length;
  const tracedFeatures = doc.features.filter((feature) => touchesOf(doc, feature).length > 0).length;
  const filesPct = fileNodes.length ? pctOf(covered.length, fileNodes.length) : null;
  return {
    files: { total: fileNodes.length, covered: covered.length, pct: filesPct },
    features: { total: doc.features.length, traced: tracedFeatures, pct: pctOf(tracedFeatures, doc.features.length) },
    touchpoints: { total: doc.touchpoints.length, traced: tracedTouches, pct: pctOf(tracedTouches, doc.touchpoints.length) },
    uncovered,
    covered,
    gapItems: doc.touchpoints
      .map((touch) => ({ id: touch.id, label: touch.label, featureId: touch.featureId, gaps: touchGaps(doc, touch) }))
      .filter((item) => item.gaps > 0),
    pct: filesPct ?? pctOf(tracedTouches, doc.touchpoints.length),
  };
}

// ── Ask: context for the selected touchpoints ──

const MAX_CONTEXT_CHARS = 12000;

/** Text for the Ask chat: the chosen features / touchpoints, their traces, files and lines, then the task. */
export function buildTraceAskContext(doc: FeatureTraceDoc, ids: string[], task: string): string {
  const focus = traceFocus(doc, ids);
  const lines: string[] = [];
  const featureIds = [...new Set(focus.chains.map((chain) => chain.touchpoint.featureId))];
  lines.push(`Feature Trace context from Sync Rate (${focus.chains.length} touchpoint${focus.chains.length === 1 ? "" : "s"} in ${featureIds.length} feature${featureIds.length === 1 ? "" : "s"}).`);
  for (const featureId of featureIds) {
    const feature = doc.features.find((item) => item.id === featureId);
    lines.push("", `## Feature: ${feature?.name ?? featureId} (${featureId})${feature?.summary ? ` — ${feature.summary}` : ""}`);
    for (const chain of focus.chains.filter((item) => item.touchpoint.featureId === featureId)) {
      const touch = chain.touchpoint;
      const dir = touchDirection(touch);
      lines.push(`- Touchpoint: ${touch.label} [${touch.kind}${touch.subKind ? `/${touch.subKind}` : ""}${dir ? `, ${dir}` : ""}] (${touch.id})`);
      for (const ev of touch.evidence) lines.push(`  evidence: ${ev.file}${ev.line ? `:${ev.line}` : ""}`);
      if (chain.steps.length === 0) lines.push("  trace: (no steps recorded)");
      chain.steps.forEach((step, index) => {
        const where = step.file ? ` — ${stepWhere(step)}` : "";
        if (stepIsGap(step)) lines.push(`  ${index + 1}. GAP (low confidence): ${step.gapReason || step.label}${where}`);
        else lines.push(`  ${index + 1}. ${roleLabel(step.role)}: ${step.label}${where}`);
      });
    }
  }
  if (focus.files.length) {
    lines.push("", "Files involved:");
    for (const file of focus.files.slice(0, 40)) lines.push(`- ${file.file}${file.line ? `:${file.line}` : ""}`);
  }
  let text = lines.join("\n");
  if (text.length > MAX_CONTEXT_CHARS) text = `${text.slice(0, MAX_CONTEXT_CHARS)}\n… (context shortened)`;
  const ask = task.trim() || "<describe what you want to know>";
  return `${text}\n\nQuestion: ${ask}\nUse the files and lines above as the starting point. Treat GAP lines as unverified: confirm them in the code before relying on them. Cite graph nodes and source lines with chips.`;
}

/** One feature, no task: the old "Ask about this feature" text. */
export function askAboutFeature(doc: FeatureTraceDoc, feature: TraceFeature): string {
  return buildTraceAskContext(doc, [feature.id], `Explain the feature "${feature.name}" and how its code works.`);
}
