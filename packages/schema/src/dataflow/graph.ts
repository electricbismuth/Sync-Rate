/**
 * Browser-safe helpers for dataflow.json: tolerant validation, indexing,
 * function inputs/outputs and upstream ("what does this variable depend on")
 * traversal. No Node imports here — the dashboard bundles this file.
 */
import type {
  DataFlowEdge,
  DataFlowEdgeKind,
  DataFlowFunction,
  DataFlowGraph,
  DataFlowVariable,
  DataVarKind,
} from "./types.js";

const VAR_KINDS = new Set<DataVarKind>(["param", "return", "local", "field", "global", "literal"]);
const EDGE_KINDS = new Set<DataFlowEdgeKind>(["assign", "arg", "return", "call_result", "write", "constructor", "control"]);

/**
 * The function whose code creates an edge, when the file leaves it implicit:
 * a callee's return flows into the caller (target side); every other flow is
 * written by the function that owns the source, else the target.
 */
export function deriveEdgeFunctionId(
  edge: Pick<DataFlowEdge, "source" | "target" | "kind">,
  vars: Map<string, Pick<DataFlowVariable, "functionId">>,
): string | undefined {
  const s = vars.get(edge.source)?.functionId;
  const t = vars.get(edge.target)?.functionId;
  return edge.kind === "call_result" ? t ?? s : s ?? t;
}

export interface DataFlowValidation {
  graph: DataFlowGraph | null;
  issues: string[];
  fatal?: string;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Validate and clean a dataflow graph. Broken entries are dropped (and
 * reported) instead of failing the whole file; edges whose endpoints are
 * missing are dropped. Never truncates by size.
 */
export function validateDataFlowGraph(raw: unknown): DataFlowValidation {
  const issues: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { graph: null, issues, fatal: "dataflow graph is not an object" };
  }
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.functions) || !Array.isArray(r.variables)) {
    return { graph: null, issues, fatal: "dataflow graph needs functions[] and variables[]" };
  }

  const variables: DataFlowVariable[] = [];
  const varIds = new Set<string>();
  (r.variables as unknown[]).forEach((item, i) => {
    const v = item as Record<string, unknown> | null;
    const id = str(v?.id);
    const name = str(v?.name);
    const kind = v?.kind as DataVarKind;
    if (!v || !id || !name || !VAR_KINDS.has(kind)) {
      issues.push(`variables[${i}] dropped (needs id, name and a known kind)`);
      return;
    }
    if (varIds.has(id)) return;
    varIds.add(id);
    variables.push({
      id,
      name,
      kind,
      ...(str(v.type) ? { type: str(v.type) } : {}),
      ...(str(v.functionId) ? { functionId: str(v.functionId) } : {}),
      ...(str(v.ownerClass) ? { ownerClass: str(v.ownerClass) } : {}),
      filePath: str(v.filePath) ?? "",
      ...(num(v.line) !== undefined ? { line: num(v.line) } : {}),
    });
  });

  const functions: DataFlowFunction[] = [];
  const fnIds = new Set<string>();
  (r.functions as unknown[]).forEach((item, i) => {
    const f = item as Record<string, unknown> | null;
    const id = str(f?.id);
    const name = str(f?.name);
    if (!f || !id || !name) {
      issues.push(`functions[${i}] dropped (needs id and name)`);
      return;
    }
    if (fnIds.has(id)) return;
    fnIds.add(id);
    const lr = Array.isArray(f.lineRange) && f.lineRange.length === 2 && f.lineRange.every((n) => typeof n === "number")
      ? (f.lineRange as [number, number])
      : ([0, 0] as [number, number]);
    const params = Array.isArray(f.params)
      ? (f.params as unknown[]).flatMap((p) => {
          const pr = p as Record<string, unknown> | null;
          const pname = str(pr?.name);
          if (!pr || !pname) return [];
          return [{ name: pname, ...(str(pr.type) ? { type: str(pr.type) } : {}), varId: str(pr.varId) ?? "" }];
        })
      : [];
    const calls = Array.isArray(f.calls)
      ? (f.calls as unknown[]).flatMap((c) => {
          const cr = c as Record<string, unknown> | null;
          const callee = str(cr?.callee);
          if (!cr || !callee) return [];
          return [{
            callee,
            ...(str(cr.targetId) ? { targetId: str(cr.targetId) } : {}),
            line: num(cr.line) ?? 0,
            ...(str(cr.resolution) ? { resolution: cr.resolution as DataFlowFunction["calls"][number]["resolution"] } : {}),
            ...(strList(cr.args).length ? { args: strList(cr.args) } : {}),
          }];
        })
      : [];
    functions.push({
      id,
      name,
      ...(str(f.owner) ? { owner: str(f.owner) } : {}),
      filePath: str(f.filePath) ?? "",
      lineRange: lr,
      language: str(f.language) ?? "unknown",
      signature: str(f.signature) ?? name,
      params,
      ...(str(f.returnType) ? { returnType: str(f.returnType) } : {}),
      ...(str(f.returnVarId) && varIds.has(str(f.returnVarId)!) ? { returnVarId: str(f.returnVarId) } : {}),
      reads: strList(f.reads).filter((id2) => varIds.has(id2)),
      writes: strList(f.writes).filter((id2) => varIds.has(id2)),
      locals: strList(f.locals).filter((id2) => varIds.has(id2)),
      calls,
      ...(str(f.summary) ? { summary: str(f.summary) } : {}),
    });
  });

  const varMap = new Map(variables.map((v) => [v.id, v]));
  const edges: DataFlowEdge[] = [];
  const seen = new Set<string>();
  let dangling = 0;
  (Array.isArray(r.edges) ? (r.edges as unknown[]) : []).forEach((item, i) => {
    const e = item as Record<string, unknown> | null;
    const source = str(e?.source);
    const target = str(e?.target);
    const kind = e?.kind as DataFlowEdgeKind;
    if (!e || !source || !target || !EDGE_KINDS.has(kind)) {
      issues.push(`edges[${i}] dropped (needs source, target and a known kind)`);
      return;
    }
    if (!varIds.has(source) || !varIds.has(target)) {
      dangling += 1;
      return;
    }
    const key = `${source}\u0000${target}\u0000${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    const functionId = str(e.functionId) ?? deriveEdgeFunctionId({ source, target, kind }, varMap);
    edges.push({
      source,
      target,
      kind,
      ...(functionId ? { functionId } : {}),
      ...(num(e.line) !== undefined ? { line: num(e.line) } : {}),
      ...(e.heuristic === true ? { heuristic: true } : {}),
    });
  });
  if (dangling > 0) issues.push(`${dangling} edge(s) dropped because a variable they point at is missing`);

  const stats = (r.stats && typeof r.stats === "object" ? r.stats : {}) as Record<string, unknown>;
  const graph: DataFlowGraph = {
    version: str(r.version) ?? "1.0.0",
    kind: "dataflow",
    generatedAt: str(r.generatedAt) ?? "",
    ...(str(r.gitCommitHash) ? { gitCommitHash: str(r.gitCommitHash) } : {}),
    extractor: str(r.extractor) ?? "unknown",
    languages: strList(r.languages),
    stats: {
      files: num(stats.files) ?? 0,
      skippedFiles: num(stats.skippedFiles) ?? 0,
      functions: functions.length,
      variables: variables.length,
      edges: edges.length,
      calls: num(stats.calls) ?? functions.reduce((n, f) => n + f.calls.length, 0),
      resolvedCalls: num(stats.resolvedCalls) ?? functions.reduce((n, f) => n + f.calls.filter((c) => c.targetId).length, 0),
    },
    functions,
    variables,
    edges,
    warnings: strList(r.warnings),
  };
  return { graph, issues };
}

export interface DataFlowIndex {
  graph: DataFlowGraph;
  varsById: Map<string, DataFlowVariable>;
  fnsById: Map<string, DataFlowFunction>;
  /** target var id -> edges flowing into it */
  incoming: Map<string, DataFlowEdge[]>;
  /** source var id -> edges flowing out of it */
  outgoing: Map<string, DataFlowEdge[]>;
  fnsByFile: Map<string, DataFlowFunction[]>;
  /** function id -> functions that call it */
  callers: Map<string, Set<string>>;
}

export function indexDataFlow(graph: DataFlowGraph): DataFlowIndex {
  const varsById = new Map(graph.variables.map((v) => [v.id, v]));
  const fnsById = new Map(graph.functions.map((f) => [f.id, f]));
  const incoming = new Map<string, DataFlowEdge[]>();
  const outgoing = new Map<string, DataFlowEdge[]>();
  for (const edge of graph.edges) {
    (incoming.get(edge.target) ?? incoming.set(edge.target, []).get(edge.target)!).push(edge);
    (outgoing.get(edge.source) ?? outgoing.set(edge.source, []).get(edge.source)!).push(edge);
  }
  const fnsByFile = new Map<string, DataFlowFunction[]>();
  const callers = new Map<string, Set<string>>();
  for (const fn of graph.functions) {
    (fnsByFile.get(fn.filePath) ?? fnsByFile.set(fn.filePath, []).get(fn.filePath)!).push(fn);
    for (const call of fn.calls) {
      if (!call.targetId) continue;
      (callers.get(call.targetId) ?? callers.set(call.targetId, new Set()).get(call.targetId)!).add(fn.id);
    }
  }
  for (const list of fnsByFile.values()) list.sort((a, b) => a.lineRange[0] - b.lineRange[0]);
  return { graph, varsById, fnsById, incoming, outgoing, fnsByFile, callers };
}

export interface FunctionIOView {
  inputs: DataFlowVariable[];
  outputs: DataFlowVariable[];
  reads: DataFlowVariable[];
  writes: DataFlowVariable[];
  locals: DataFlowVariable[];
}

/**
 * Inputs (params), outputs (return), reads/writes (fields, globals) and locals of one function.
 * The return value is listed as an output only when something flows into it.
 */
export function functionIO(index: DataFlowIndex, functionId: string): FunctionIOView | null {
  const fn = index.fnsById.get(functionId);
  if (!fn) return null;
  const pick = (ids: string[]) => ids.map((id) => index.varsById.get(id)).filter((v): v is DataFlowVariable => Boolean(v));
  return {
    inputs: pick(fn.params.map((p) => p.varId)),
    outputs: pick(fn.returnVarId && index.incoming.get(fn.returnVarId)?.length ? [fn.returnVarId] : []),
    reads: pick(fn.reads),
    writes: pick(fn.writes),
    locals: pick(fn.locals),
  };
}

export interface UpstreamResult {
  /** The variable the traversal started from. */
  rootId: string;
  variableIds: string[];
  functionIds: string[];
  edges: DataFlowEdge[];
  /** Hops from the root for each variable (root = 0). */
  depth: Record<string, number>;
  truncated: boolean;
}

/**
 * Everything a variable depends on to get its current value: walk data-flow
 * edges backwards (target -> source) transitively. Functions are the owners
 * of the visited variables plus the functions whose code creates the flows.
 * maxVariables guards the browser on huge graphs; `truncated` says so.
 */
export function upstreamOf(index: DataFlowIndex, rootId: string, maxVariables = 1500): UpstreamResult {
  return traverse(index, rootId, maxVariables, "up");
}

/** The reverse: everything a variable's value flows into. */
export function downstreamOf(index: DataFlowIndex, rootId: string, maxVariables = 1500): UpstreamResult {
  return traverse(index, rootId, maxVariables, "down");
}

function traverse(index: DataFlowIndex, rootId: string, maxVariables: number, dir: "up" | "down"): UpstreamResult {
  const depth: Record<string, number> = {};
  const edges: DataFlowEdge[] = [];
  const functions = new Set<string>();
  let truncated = false;
  if (!index.varsById.has(rootId)) {
    return { rootId, variableIds: [], functionIds: [], edges, depth, truncated };
  }
  depth[rootId] = 0;
  const queue: string[] = [rootId];
  const order: string[] = [rootId];
  const edgeKeys = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift()!;
    const next = dir === "up" ? index.incoming.get(current) ?? [] : index.outgoing.get(current) ?? [];
    for (const edge of next) {
      const other = dir === "up" ? edge.source : edge.target;
      if (!(other in depth)) {
        if (order.length >= maxVariables) {
          truncated = true;
          continue;
        }
        depth[other] = depth[current] + 1;
        order.push(other);
        queue.push(other);
      }
      const key = `${edge.source}\u0000${edge.target}\u0000${edge.kind}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        edges.push(edge);
        if (edge.functionId) functions.add(edge.functionId);
      }
    }
  }
  for (const id of order) {
    const fnId = index.varsById.get(id)?.functionId;
    if (fnId) functions.add(fnId);
  }
  return {
    rootId,
    variableIds: order,
    functionIds: [...functions].filter((id) => index.fnsById.has(id)),
    edges,
    depth,
    truncated,
  };
}

/** Short human label for a variable, e.g. "count (field of Counter)". */
export function describeVariable(index: DataFlowIndex, v: DataFlowVariable): string {
  const fn = v.functionId ? index.fnsById.get(v.functionId) : undefined;
  const fnName = fn ? (fn.owner ? `${fn.owner}.${fn.name}` : fn.name) : "";
  switch (v.kind) {
    case "param":
      return `${v.name} (input of ${fnName})`;
    case "return":
      return `${fnName} returns`;
    case "local":
      return `${v.name} (in ${fnName})`;
    case "field":
      return `${v.ownerClass ? `${v.ownerClass}.` : ""}${v.name} (field)`;
    case "global":
      return `${v.name} (global)`;
    case "literal":
      return `${v.name} (value passed in ${fnName})`;
  }
}

/**
 * Clean an agent-written `io` block on a structural function node. Accepts
 * strings ("count: Int") or objects; returns null when nothing usable is left.
 */
export function normalizeFunctionIO(raw: unknown): import("./types.js").FunctionIO | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const list = (value: unknown) => {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      if (typeof item === "string") {
        const m = /^\s*([^:]+?)\s*(?::\s*(.+))?$/.exec(item);
        return m && m[1] ? [{ name: m[1], ...(m[2] ? { type: m[2] } : {}) }] : [];
      }
      if (!item || typeof item !== "object") return [];
      const o = item as Record<string, unknown>;
      const name = str(o.name);
      if (!name) return [];
      return [{
        name,
        ...(str(o.type) ? { type: str(o.type) } : {}),
        ...(str(o.varId) ? { varId: str(o.varId) } : {}),
        ...(str(o.description) ? { description: str(o.description) } : {}),
      }];
    });
  };
  const inputs = list(r.inputs ?? r.params ?? r.parameters);
  const outputs = list(r.outputs ?? r.returns);
  const reads = list(r.reads);
  const writes = list(r.writes);
  if (inputs.length + outputs.length + reads.length + writes.length === 0) return null;
  return {
    inputs,
    outputs,
    ...(reads.length ? { reads } : {}),
    ...(writes.length ? { writes } : {}),
  };
}
