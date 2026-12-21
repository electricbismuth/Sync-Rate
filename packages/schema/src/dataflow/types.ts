/**
 * Data-flow graph types (dataflow.json).
 *
 * Value-flow edges for the lineage map. The Code Map lists the same classes,
 * functions, and variables; this file records how values move between them.
 * Optional: projects without dataflow.json simply have no lineage walk.
 */

/** param = function input, return = function result, local = variable inside a
 * function, field = class/object state, global = module/top-level variable,
 * literal = a constant passed at a call site. */
export type DataVarKind = "param" | "return" | "local" | "field" | "global" | "literal";

export interface DataFlowVariable {
  id: string;
  name: string;
  kind: DataVarKind;
  type?: string;
  /** Function that owns a param/return/local/literal. */
  functionId?: string;
  /** Class/object that owns a field. */
  ownerClass?: string;
  filePath: string;
  line?: number;
}

export interface DataFlowParam {
  name: string;
  type?: string;
  varId: string;
}

export interface DataFlowCall {
  callee: string;
  /** Resolved function id, when the callee could be matched. */
  targetId?: string;
  line: number;
  /** How the callee was matched: owner method, same file, constructor, typed receiver, or by unique name in the project. */
  resolution?: "owner" | "file" | "import" | "constructor" | "typed" | "project";
  /** Short text of each argument, e.g. ["\"won\""] for endGame("won"). */
  args?: string[];
}

export interface DataFlowFunction {
  id: string;
  name: string;
  /** Class/object/companion that declares the function; absent for free functions. */
  owner?: string;
  filePath: string;
  lineRange: [number, number];
  language: string;
  signature: string;
  params: DataFlowParam[];
  returnType?: string;
  returnVarId?: string;
  /** Fields/globals the function reads. */
  reads: string[];
  /** Fields/globals the function writes. */
  writes: string[];
  locals: string[];
  calls: DataFlowCall[];
  /** Plain-language summary (added by the /sync-up agent). */
  summary?: string;
}

/**
 * assign: value flows into a local/param by assignment or declaration.
 * arg: a caller's argument flows into a callee parameter.
 * return: value flows into the function's return.
 * call_result: a callee's return flows into a variable/return/field.
 * write: value is stored in a field/global.
 * constructor: a constructor argument initialises a field.
 * control: a value in an if/while/for/switch condition decides whether the
 *   target is set (an assignment, return, write, or call argument inside it).
 */
export type DataFlowEdgeKind = "assign" | "arg" | "return" | "call_result" | "write" | "constructor" | "control";

export interface DataFlowEdge {
  /** Variable id the value comes from. */
  source: string;
  /** Variable id the value goes to. */
  target: string;
  kind: DataFlowEdgeKind;
  /** Function whose code creates the flow (absent for module-level code). */
  functionId?: string;
  line?: number;
  /** True when the callee was matched only by a unique name (no type info). */
  heuristic?: boolean;
}

export interface DataFlowStats {
  files: number;
  skippedFiles: number;
  functions: number;
  variables: number;
  edges: number;
  calls: number;
  resolvedCalls: number;
}

export interface DataFlowGraph {
  version: string;
  kind: "dataflow";
  generatedAt: string;
  gitCommitHash?: string;
  extractor: string;
  languages: string[];
  stats: DataFlowStats;
  functions: DataFlowFunction[];
  variables: DataFlowVariable[];
  edges: DataFlowEdge[];
  warnings: string[];
}

/** Inputs/outputs attached to a structural function node (optional, agent-written). */
export interface FunctionIOVar {
  name: string;
  type?: string;
  /** Matching variable id in dataflow.json, when known. */
  varId?: string;
  description?: string;
}

export interface FunctionIO {
  inputs: FunctionIOVar[];
  outputs: FunctionIOVar[];
  reads?: FunctionIOVar[];
  writes?: FunctionIOVar[];
}
