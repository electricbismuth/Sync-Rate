/**
 * Criterion-based backward lineage ("what does this variable's value come from?").
 *
 * Seed: the selected variable plus its same-name siblings, meaning variables with the same
 * name in the same scope (the same function for params/locals/returns, the same class for
 * fields, the same file for module globals), excluding literals. Example: a Kotlin param `x`
 * shadowed by `val x = x` gives `param:f:x` and `local:f:x`, and both are seeds.
 *
 * Walk: only def-use value edges, from a value's definition to its use, followed backwards:
 *   assign       x = expr                 (expr's variables -> x)
 *   return       return expr              (expr's variables -> the function's return value)
 *   arg          f(a)                     (a -> f's parameter)
 *   call_result  y = f(...)               (f's return value -> y)
 *   write        obj.field = v / list.add(v)   (v -> the field or global it is stored in)
 *   constructor  Foo(a)                   (a -> the field the constructor stores it in)
 *   control      if (c) { x = ... }       (c decides whether x is set; also call arguments inside the if)
 * The first six carry a value. control carries a decision and is walked unless
 * includeDecisions is false. "Guessed" edges (calls matched only by a unique name) are walked
 * unless includeGuessed is false.
 *
 * Call-site matching (no unrelated callers): entering a callee through its return value
 * (call_result) remembers the call site's function. When the walk reaches that callee's
 * parameters, it follows only the argument edges from that same call site, not every caller
 * in the project. Starting inside a function, its parameters do follow all callers, because
 * the value really can come from any of them. Passing through a field or global (shared state)
 * forgets the call site, since any writer may have set it.
 *
 * Related callers first: when the walk reaches a parameter with no call site remembered (for
 * example through a field such as `detector.pinchPoint`, which `update(thumbTip, ...)` writes),
 * and some of the parameter's callers are functions already in the lineage, it follows only those
 * callers. A test or another feature calling the same method is skipped and counted. If no caller
 * is related (for example the selected variable is itself a parameter), all callers are followed.
 *
 * Only variables on a walked path are included. A function appears only as the container of
 * such variables; its other params and locals are not pulled in.
 *
 * Hubs: before walking upstream through a variable, count the distinct scopes (functions,
 * classes, modules) it feeds that are not already in the lineage. If that is more than hubLimit,
 * the variable is a boundary (a "shared entry"). It is shown once and the walk stops there.
 * Seeds are never boundaries.
 */
import type { DataFlowEdge, DataFlowEdgeKind, DataFlowVariable } from "./types.js";
import type { DataFlowIndex, UpstreamResult } from "./graph.js";

export const LINEAGE_EDGE_KINDS: ReadonlySet<DataFlowEdgeKind> = new Set<DataFlowEdgeKind>([
  "assign", "return", "arg", "call_result", "write", "constructor", "control",
]);
export const DEFAULT_HUB_LIMIT = 8;
const MAX_CALL_DEPTH = 4;
const MAX_STATES = 50_000;

export interface LineageOptions {
  /** Stop including variables after this many (the result says truncated). */
  maxVariables?: number;
  /** A variable feeding more than this many unrelated scopes is a boundary. 0 turns hub dampening off. */
  hubLimit?: number;
  /** Walk edges whose call was matched only by a unique name. Default true. */
  includeGuessed?: boolean;
  /** Walk control edges (condition values that decide whether a value is set). Default true. */
  includeDecisions?: boolean;
}

export interface LineageResult extends UpstreamResult {
  seeds: string[];
  /** Variables shown as shared entries; the walk did not continue upstream through them. */
  boundaries: string[];
  /** Unrelated scopes each boundary feeds (for the tooltip). */
  boundaryFanOut: Record<string, number>;
  skipped: { otherCallSites: number; guessed: number };
  options: Required<LineageOptions>;
}

export function scopeKey(v: DataFlowVariable): string {
  if (v.functionId) return `fn:${v.functionId}`;
  if (v.kind === "field") return `class:${v.filePath}:${v.ownerClass ?? ""}`;
  return `file:${v.filePath}`;
}

/** The selected variable plus variables with the same name in the same scope (not literals). */
export function lineageSeeds(index: DataFlowIndex, rootId: string): string[] {
  const root = index.varsById.get(rootId);
  if (!root) return [];
  const key = scopeKey(root);
  const seeds = [rootId];
  const pool = root.functionId
    ? index.graph.variables.filter((v) => v.functionId === root.functionId)
    : index.graph.variables.filter((v) => !v.functionId && v.filePath === root.filePath);
  for (const v of pool) {
    if (v.id !== rootId && v.kind !== "literal" && v.name === root.name && scopeKey(v) === key) seeds.push(v.id);
  }
  return seeds;
}

function isState(v: DataFlowVariable | undefined): boolean {
  return v?.kind === "field" || v?.kind === "global";
}

export function lineageOf(index: DataFlowIndex, rootId: string, options: LineageOptions = {}): LineageResult {
  const opts: Required<LineageOptions> = {
    maxVariables: options.maxVariables ?? 400,
    hubLimit: options.hubLimit ?? DEFAULT_HUB_LIMIT,
    includeGuessed: options.includeGuessed ?? true,
    includeDecisions: options.includeDecisions ?? true,
  };
  const seeds = lineageSeeds(index, rootId);
  const result: LineageResult = {
    rootId, seeds, variableIds: [], functionIds: [], edges: [], depth: {}, truncated: false,
    boundaries: [], boundaryFanOut: {}, skipped: { otherCallSites: 0, guessed: 0 }, options: opts,
  };
  if (seeds.length === 0) return result;

  const included = new Set<string>();
  const includedScopes = new Set<string>();
  const include = (id: string, depth: number): boolean => {
    if (included.has(id)) return true;
    if (included.size >= opts.maxVariables) {
      result.truncated = true;
      return false;
    }
    included.add(id);
    result.variableIds.push(id);
    result.depth[id] = depth;
    const v = index.varsById.get(id);
    if (v) includedScopes.add(scopeKey(v));
    return true;
  };
  const usable = (e: DataFlowEdge): boolean => {
    if (!LINEAGE_EDGE_KINDS.has(e.kind)) return false;
    if (e.kind === "control" && !opts.includeDecisions) return false;
    if (e.heuristic && !opts.includeGuessed) return false;
    return true;
  };
  const sinkScopes = new Map<string, Set<string>>();
  const sinksOf = (id: string): Set<string> => {
    let s = sinkScopes.get(id);
    if (!s) {
      s = new Set();
      for (const e of index.outgoing.get(id) ?? []) {
        if (!usable(e)) continue;
        const t = index.varsById.get(e.target);
        if (t) s.add(scopeKey(t));
      }
      sinkScopes.set(id, s);
    }
    return s;
  };
  const seedSet = new Set(seeds);
  const boundary = new Set<string>();
  const edgeKeys = new Set<string>();
  const addEdge = (e: DataFlowEdge) => {
    const key = `${e.source}\u0000${e.target}\u0000${e.kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    result.edges.push(e);
  };

  interface State { id: string; stack: string[]; depth: number }
  const queue: State[] = [];
  const seenStates = new Set<string>();
  const push = (s: State) => {
    const key = `${s.id}|${s.stack.join(",")}`;
    if (seenStates.has(key) || seenStates.size >= MAX_STATES) return;
    seenStates.add(key);
    queue.push(s);
  };
  for (const id of seeds) {
    include(id, 0);
    push({ id, stack: [], depth: 0 });
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (boundary.has(cur.id)) continue;
    const curVar = index.varsById.get(cur.id);
    if (!seedSet.has(cur.id) && opts.hubLimit > 0) {
      const own = curVar ? scopeKey(curVar) : "";
      let unrelated = 0;
      for (const s of sinksOf(cur.id)) if (s !== own && !includedScopes.has(s)) unrelated++;
      if (unrelated > opts.hubLimit) {
        boundary.add(cur.id);
        result.boundaries.push(cur.id);
        result.boundaryFanOut[cur.id] = unrelated;
        continue;
      }
    }
    const incoming = index.incoming.get(cur.id) ?? [];
    let relatedCallers: Set<string> | null = null;
    if (curVar?.kind === "param" && cur.stack.length === 0 && !seedSet.has(cur.id)) {
      const callerScopes = new Set<string>();
      for (const e of incoming) {
        if (e.kind !== "arg" || (e.heuristic && !opts.includeGuessed)) continue;
        const src = index.varsById.get(e.source);
        if (src) callerScopes.add(scopeKey(src));
      }
      const related = [...callerScopes].filter((k) => includedScopes.has(k));
      if (related.length > 0 && related.length < callerScopes.size) relatedCallers = new Set(related);
    }
    for (const e of incoming) {
      if (!LINEAGE_EDGE_KINDS.has(e.kind)) continue;
      if (e.kind === "control" && !opts.includeDecisions) continue;
      if (relatedCallers && e.kind === "arg") {
        const src = index.varsById.get(e.source);
        if (!src || !relatedCallers.has(scopeKey(src))) {
          result.skipped.otherCallSites++;
          continue;
        }
      }
      if (e.heuristic && !opts.includeGuessed) {
        result.skipped.guessed++;
        continue;
      }
      let stack = cur.stack;
      if (isState(curVar)) stack = [];
      if (e.kind === "call_result") {
        const site = e.functionId ?? index.varsById.get(e.target)?.functionId;
        stack = site ? [...stack, site].slice(-MAX_CALL_DEPTH) : stack;
      } else if (e.kind === "arg" && stack.length > 0) {
        const site = e.functionId ?? index.varsById.get(e.source)?.functionId;
        if (site !== stack[stack.length - 1]) {
          result.skipped.otherCallSites++;
          continue;
        }
        stack = stack.slice(0, -1);
      }
      if (!include(e.source, cur.depth + 1)) continue;
      addEdge(e);
      push({ id: e.source, stack, depth: cur.depth + 1 });
    }
  }

  const fns = new Set<string>();
  for (const id of result.variableIds) {
    const fnId = index.varsById.get(id)?.functionId;
    if (fnId && index.fnsById.has(fnId)) fns.add(fnId);
  }
  result.functionIds = [...fns];
  return result;
}
