/**
 * Pull classes, functions, and variables out of a source file, then link them
 * into Code Map nodes (contains / calls) and a data-flow graph (lineage).
 */
import type {
  DataFlowCall,
  DataFlowEdge,
  DataFlowFunction,
  DataFlowGraph,
  DataFlowVariable,
  DataVarKind,
} from "@sync-rate/schema/dataflow";
import type { GraphEdge, GraphNode } from "@sync-rate/schema/types";

export interface ScanVar {
  id: string;
  name: string;
  kind: DataVarKind;
  line: number;
  functionId?: string;
  ownerClass?: string;
}

/**
 * Names in reads / argNames are variable names, or encoded sources:
 * "#prop:game.lives" (an object property), "#ret:checkWin" or "#ret:game.endGame"
 * (a call's return value), "#lit:\"won\"" (a literal argument).
 */
export interface ScanCall {
  name: string;
  line: number;
  argNames: string[][];
  /** Object the method is called on: game.endGame() -> "game". */
  recv?: string;
  /** Short text of each argument. */
  args?: string[];
  /** Condition values that decide whether this call runs. */
  controls?: string[];
}

export interface ScanFlow {
  line: number;
  reads: string[];
  call?: ScanCall;
  /** Condition values that decide whether this flow happens. */
  controls?: string[];
}

export interface ScanFn {
  id: string;
  name: string;
  line: number;
  endLine: number;
  ownerClass?: string;
  parentId?: string;
  params: ScanVar[];
  locals: ScanVar[];
  returnVar: ScanVar;
  calls: ScanCall[];
  assigns: Array<ScanFlow & { targetId: string }>;
  returns: ScanFlow[];
  fieldWrites: Array<ScanFlow & { field: string }>;
  /** Writes to object properties: game.lives -= 1 -> prop "game.lives". */
  propWrites?: Array<ScanFlow & { prop: string }>;
}

export interface ScanClass {
  name: string;
  line: number;
  endLine: number;
  tag: "class" | "interface" | "enum";
  fields: ScanVar[];
}

export interface FileScan {
  classes: ScanClass[];
  functions: ScanFn[];
  globals: ScanVar[];
  /** Object literal methods: { endGame } -> prop "game.endGame" is the function endGame. */
  propMethods?: Array<{ prop: string; fnName: string; fnId?: string }>;
  /** Object properties set at module level. */
  globalPropWrites?: Array<ScanFlow & { prop: string }>;
}

interface Tok {
  t: "id" | "op" | "str" | "num";
  v: string;
  line: number;
  /** Source text of a string or number literal (short). */
  s?: string;
}

const SKIP = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "return",
  "new", "typeof", "instanceof", "void", "delete", "await", "async", "function", "class",
  "const", "let", "var", "using", "interface", "type", "enum", "export", "import", "from",
  "as", "of", "in", "extends", "implements", "public", "private", "protected", "readonly",
  "static", "get", "set", "constructor", "super", "this", "yield", "try", "catch", "finally",
  "throw", "default", "declare", "abstract", "namespace", "module", "package", "true", "false",
  "null", "undefined", "never", "unknown", "any", "string", "number", "boolean", "object",
  "symbol", "bigint", "satisfies", "keyof", "infer", "asserts", "unique", "is", "assert",
]);

const ASSIGN_OPS = new Set(["=", "+=", "-=", "*=", "/=", "**=", "<<=", ">>=", "++", "--"]);
const CONDITION_KEYWORDS = new Set(["if", "while", "for", "switch"]);
/** A line ending in one of these continues on the next line. */
const CONTINUES = new Set([
  "=", "+", "-", "*", "/", "%", "&&", "||", "??", "?", ":", ",", ".", "?.", "(", "[", "{", "=>", "==", "===",
  "!=", "!==", "<", ">", "<=", ">=", "+=", "-=", "*=", "/=", "!", "&", "|", "^",
]);
/** A line starting with one of these continues the previous line. */
const LEADS = new Set([".", "?.", ")", "]", ",", "&&", "||", "??", "?", ":", "+", "*", "/", "=", "==", "===", "!=", "!=="]);

const MODIFIER = new Set([
  "public", "private", "protected", "readonly", "static", "abstract", "declare", "override", "async", "get", "set",
]);

function emptyScan(): FileScan {
  return { classes: [], functions: [], globals: [], propMethods: [], globalPropWrites: [] };
}

function tokText(t: Tok): string {
  return t.s ?? t.v;
}

function languageOf(filePath: string): string {
  if (/\.tsx?$/i.test(filePath)) return "typescript";
  if (/\.jsx?$|\.mjs$|\.cjs$/i.test(filePath)) return "javascript";
  if (/\.py$/i.test(filePath)) return "python";
  if (/\.kt$|\.kts$/i.test(filePath)) return "kotlin";
  if (/\.java$/i.test(filePath)) return "java";
  if (/\.cs$/i.test(filePath)) return "csharp";
  if (/\.(c|h)$/i.test(filePath)) return "c";
  if (/\.(cc|cpp|cxx|hpp|hxx)$/i.test(filePath)) return "cpp";
  if (/\.go$/i.test(filePath)) return "go";
  if (/\.rs$/i.test(filePath)) return "rust";
  if (/\.lua$/i.test(filePath)) return "lua";
  return "text";
}

export function scanSource(filePath: string, text: string): FileScan {
  if (!text || text.length > 1_500_000) return emptyScan();
  if (/\.(tsx?|jsx?|mjs|cjs)$/i.test(filePath)) return scanJavaScript(text);
  if (/\.py$/i.test(filePath)) return scanPython(text);
  if (/\.kt$|\.kts$/i.test(filePath)) return scanKotlin(text);
  if (/\.java$/i.test(filePath)) return scanJava(text);
  if (/\.cs$/i.test(filePath)) return scanCSharp(text);
  if (/\.(c|h|cc|cpp|cxx|hpp|hxx)$/i.test(filePath)) return scanCFamily(text);
  if (/\.go$/i.test(filePath)) return scanGo(text);
  if (/\.rs$/i.test(filePath)) return scanRust(text);
  if (/\.lua$/i.test(filePath)) return scanLua(text);
  return emptyScan();
}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let line = 1;
  const n = src.length;
  const stack: Array<"code" | "tmpl"> = ["code"];
  const bump = (ch: string) => {
    if (ch === "\n") line += 1;
  };
  while (i < n) {
    const c = src[i];
    if (c === "\n") {
      line += 1;
      i += 1;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r") {
      i += 1;
      continue;
    }
    const mode = stack[stack.length - 1];
    if (mode === "tmpl") {
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (c === "`") {
        stack.pop();
        i += 1;
        continue;
      }
      if (c === "$" && src[i + 1] === "{") {
        stack.push("code");
        i += 2;
        continue;
      }
      bump(c);
      i += 1;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        bump(src[i]);
        i += 1;
      }
      i += 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const q = c;
      const start = i;
      const startLine = line;
      i += 1;
      while (i < n && src[i] !== q) {
        if (src[i] === "\\") i += 2;
        else {
          bump(src[i]);
          i += 1;
        }
      }
      i += 1;
      out.push({ t: "str", v: "", line: startLine, s: src.slice(start, Math.min(i, start + 40)) });
      continue;
    }
    if (c === "`") {
      stack.push("tmpl");
      i += 1;
      out.push({ t: "str", v: "", line });
      continue;
    }
    if (c >= "0" && c <= "9") {
      const start = i;
      while (i < n && /[0-9a-fxA-F_.]/.test(src[i])) i += 1;
      out.push({ t: "num", v: "", line, s: src.slice(start, i) });
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      i += 1;
      while (i < n && /[A-Za-z0-9_$]/.test(src[i])) i += 1;
      out.push({ t: "id", v: src.slice(start, i), line });
      continue;
    }
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (["===", "!==", "**=", ">>>", "<<=", ">>="].includes(three)) {
      out.push({ t: "op", v: three, line });
      i += 3;
      continue;
    }
    if (["=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "**", "<<", ">>"].includes(two)) {
      out.push({ t: "op", v: two, line });
      i += 2;
      continue;
    }
    out.push({ t: "op", v: c, line });
    i += 1;
    if (c === "}" && stack.length > 1 && stack[stack.length - 1] === "code") stack.pop();
  }
  return out;
}

class Parser {
  i = 0;
  fnSeq = 0;
  varSeq = 0;
  readonly scan = emptyScan();
  readonly classes: ScanClass[] = [];
  readonly functions: ScanFn[] = [];
  /** Open if/while/for/switch conditions: active until token index `end`. */
  conds: Array<{ end: number; sources: string[] }> = [];
  /** Argument texts from the last readArgLists call. */
  argText: string[] = [];

  constructor(private readonly toks: Tok[]) {}

  eof(): boolean {
    return this.i >= this.toks.length;
  }

  cur(): Tok | undefined {
    return this.toks[this.i];
  }

  at(v: string): boolean {
    return this.cur()?.v === v;
  }

  eat(v: string): boolean {
    if (!this.at(v)) return false;
    this.i += 1;
    return true;
  }

  takeId(): { v: string; line: number } | null {
    const t = this.cur();
    if (!t || t.t !== "id") return null;
    this.i += 1;
    return { v: t.v, line: t.line };
  }

  skipBalanced(open: string, close: string): void {
    if (!this.eat(open)) return;
    let depth = 1;
    while (!this.eof() && depth > 0) {
      if (this.at(open)) depth += 1;
      else if (this.at(close)) depth -= 1;
      this.i += 1;
    }
  }

  skipGenerics(): void {
    if (!this.at("<")) return;
    let depth = 0;
    while (!this.eof()) {
      if (this.at("<")) depth += 1;
      else if (this.at(">")) {
        depth -= 1;
        this.i += 1;
        if (depth === 0) return;
        continue;
      }
      this.i += 1;
    }
  }

  /** Skip a type at paren/comma depth 0. */
  skipType(): void {
    let angle = 0;
    let paren = 0;
    let brace = 0;
    let bracket = 0;
    while (!this.eof()) {
      const v = this.cur()?.v;
      if (angle === 0 && paren === 0 && brace === 0 && bracket === 0 && (v === "," || v === ")" || v === "=" || v === ";" || v === "{" || v === "}")) return;
      if (v === "<") angle += 1;
      else if (v === ">") angle = Math.max(0, angle - 1);
      else if (v === "(") paren += 1;
      else if (v === ")") paren = Math.max(0, paren - 1);
      else if (v === "{") brace += 1;
      else if (v === "}") brace = Math.max(0, brace - 1);
      else if (v === "[") bracket += 1;
      else if (v === "]") bracket = Math.max(0, bracket - 1);
      this.i += 1;
    }
  }

  /** Condition values that decide the statement at the current token. */
  controls(): string[] | undefined {
    this.conds = this.conds.filter((c) => c.end >= this.i);
    if (!this.conds.length) return undefined;
    return [...new Set(this.conds.flatMap((c) => c.sources))];
  }

  /** Index of the bracket that closes the one at idx. */
  matchClose(idx: number): number {
    const open = this.toks[idx]?.v;
    const close = open === "(" ? ")" : open === "[" ? "]" : "}";
    let depth = 0;
    for (let j = idx; j < this.toks.length; j++) {
      const t = this.toks[j];
      if (t.t !== "op") continue;
      if (t.v === open) depth += 1;
      else if (t.v === close) {
        depth -= 1;
        if (depth === 0) return j;
      }
    }
    return this.toks.length - 1;
  }

  /** Index of the last token of the statement starting at idx (a block, an if/else chain, or up to ;). */
  stmtEnd(idx: number): number {
    const t = this.toks[idx];
    if (!t) return this.toks.length - 1;
    if (t.t === "op" && t.v === "{") return this.matchClose(idx);
    if (CONDITION_KEYWORDS.has(t.v) && this.toks[idx + 1]?.v === "(") {
      let end = this.stmtEnd(this.matchClose(idx + 1) + 1);
      if (t.v === "if") while (this.toks[end + 1]?.v === "else") end = this.stmtEnd(end + 2);
      return end;
    }
    let depth = 0;
    for (let j = idx; j < this.toks.length; j++) {
      const tk = this.toks[j];
      const prev = this.toks[j - 1];
      if (depth === 0 && j > idx && prev && tk.line > prev.line && !CONTINUES.has(prev.v) && !(tk.t === "op" && LEADS.has(tk.v))) return j - 1;
      if (tk.t !== "op") continue;
      if (tk.v === "(" || tk.v === "[" || tk.v === "{") depth += 1;
      else if (tk.v === ")" || tk.v === "]" || tk.v === "}") {
        if (depth === 0) return j - 1;
        depth -= 1;
      } else if (tk.v === ";" && depth === 0) return j;
    }
    return this.toks.length - 1;
  }

  /**
   * Values read by a condition between open and close parens. Calls inside it
   * are recorded on fn; their return values count as sources. Leaves i after close.
   */
  scanCondition(fn: ScanFn, open: number, close: number): string[] {
    const sources: string[] = [];
    const call = (name: string, line: number, recv?: string) => {
      const argNames = this.readArgLists();
      fn.calls.push({ name, line, argNames, args: this.argText, controls: this.controls(), ...(recv ? { recv } : {}) });
      sources.push(`#ret:${recv && recv !== "this" ? `${recv}.` : ""}${name}`);
    };
    this.i = open + 1;
    while (this.i < close) {
      const t = this.toks[this.i];
      const n1 = this.toks[this.i + 1];
      const n2 = this.toks[this.i + 2];
      const n3 = this.toks[this.i + 3];
      if (t.t === "id" && t.v === "this" && n1?.v === "." && n2?.t === "id") {
        if (n3?.v === "(") {
          this.i += 4;
          call(n2.v, n2.line, "this");
          continue;
        }
        sources.push(n2.v);
        this.i += 3;
        continue;
      }
      if (t.t === "id" && !SKIP.has(t.v)) {
        if (n1?.v === "(") {
          this.i += 2;
          call(t.v, t.line);
          continue;
        }
        if (n1?.v === "." && n2?.t === "id") {
          if (n3?.v === "(") {
            this.i += 4;
            call(n2.v, n2.line, t.v);
            continue;
          }
          sources.push(`#prop:${t.v}.${n2.v}`);
          this.i += 3;
          while (this.at(".") && this.toks[this.i + 1]?.t === "id") {
            if (this.toks[this.i + 2]?.v === "(") {
              this.i += 3;
              this.readArgLists();
            } else this.i += 2;
          }
          continue;
        }
        sources.push(t.v);
      }
      this.i += 1;
    }
    this.i = close + 1;
    return [...new Set(sources)];
  }

  /** if / while / for / switch: record the condition and the statements it decides. Caller is at the keyword. */
  parseCondition(fn: ScanFn): void {
    const kw = this.cur()!.v;
    const open = this.i + 1;
    const close = this.matchClose(open);
    let sources: string[];
    const a = this.toks[open + 1];
    const b = this.toks[open + 2];
    const c = this.toks[open + 3];
    if (kw === "for" && a && (a.v === "const" || a.v === "let" || a.v === "var") && b?.t === "id") {
      const loopVar = this.freshVar(b.v, "local", b.line, fn.id, fn.ownerClass);
      fn.locals.push(loopVar);
      const iterates = c?.v === "of" || c?.v === "in";
      sources = this.scanCondition(fn, iterates ? open + 3 : open + 2, close);
      if (iterates) fn.assigns.push({ line: b.line, targetId: loopVar.id, reads: sources, controls: this.controls() });
    } else {
      sources = this.scanCondition(fn, open, close);
    }
    let end = this.stmtEnd(close + 1);
    if (kw === "if") while (this.toks[end + 1]?.v === "else") end = this.stmtEnd(end + 2);
    if (sources.length) this.conds.push({ end, sources });
  }

  /** `= { key: value, method, other() {} }` for a variable named base. Caller is at "{". */
  parseObjectLiteral(owner: ScanFn | null, base: string, ownerClass?: string): void {
    const close = this.matchClose(this.i);
    const write = (prop: string, line: number, reads: string[], call?: ScanCall) => {
      const flow = { line, prop, reads, ...(call ? { call } : {}), controls: this.controls() };
      if (owner) {
        (owner.propWrites ??= []).push(flow);
        if (call) owner.calls.push({ ...call, controls: flow.controls });
      } else (this.scan.globalPropWrites ??= []).push(flow);
    };
    const method = (prop: string, fnName: string, fnId?: string) => (this.scan.propMethods ??= []).push({ prop, fnName, ...(fnId ? { fnId } : {}) });
    this.i += 1;
    while (this.i < close) {
      const key = this.cur()!;
      const nxt = this.toks[this.i + 1]?.v;
      const name = key.t === "id" ? key.v : key.t === "str" ? (key.s ?? "").slice(1, -1) : "";
      if (name && key.t === "id" && (nxt === "," || this.i + 1 === close)) {
        write(`${base}.${name}`, key.line, [name]);
        method(`${base}.${name}`, name);
        this.i += 2;
        continue;
      }
      if (name && nxt === ":") {
        this.i += 2;
        if (this.looksLikeFunctionExpr()) {
          const f = this.parseFunctionExpr(name, key.line, ownerClass, owner?.id);
          method(`${base}.${name}`, name, f.id);
        } else {
          const expr = this.readExpr(true);
          write(`${base}.${name}`, key.line, expr.field ? [expr.field, ...expr.reads] : expr.reads, expr.call);
        }
        this.eat(",");
        continue;
      }
      if (name && key.t === "id" && nxt === "(") {
        const f = this.makeFn(name, key.line, ownerClass, owner?.id);
        this.i += 1;
        this.parseParams(f);
        this.skipUntilBraceOrSemi();
        if (this.at("{")) this.walkBlock(f);
        method(`${base}.${name}`, name, f.id);
        this.eat(",");
        continue;
      }
      this.i += 1;
    }
    this.i = close + 1;
  }

  freshVar(name: string, kind: DataVarKind, line: number, functionId?: string, ownerClass?: string): ScanVar {
    this.varSeq += 1;
    return { id: `${kind}:${name}:${line}:${this.varSeq}`, name, kind, line, functionId, ownerClass };
  }

  makeFn(name: string, line: number, ownerClass?: string, parentId?: string): ScanFn {
    this.fnSeq += 1;
    const id = `fn:${ownerClass ? `${ownerClass}.` : ""}${name}:${line}:${this.fnSeq}`;
    const ret = this.freshVar("(return)", "return", line, id, ownerClass);
    const fn: ScanFn = {
      id, name, line, endLine: line, ownerClass, parentId,
      params: [], locals: [], returnVar: ret, calls: [], assigns: [], returns: [], fieldWrites: [], propWrites: [],
    };
    this.functions.push(fn);
    return fn;
  }

  parseParams(fn: ScanFn): void {
    if (!this.eat("(")) return;
    let depth = 1;
    while (!this.eof() && depth > 0) {
      if (this.at("(") || this.at("{") || this.at("[")) {
        depth += 1;
        this.i += 1;
        continue;
      }
      if (this.at(")") || this.at("}") || this.at("]")) {
        depth -= 1;
        this.i += 1;
        continue;
      }
      if (depth === 1 && this.cur()?.t === "id") {
        const name = this.cur()!;
        if (!SKIP.has(name.v) && name.v !== "this") {
          const next = this.toks[this.i + 1]?.v;
          if (next !== "(") {
            fn.params.push(this.freshVar(name.v, "param", name.line, fn.id, fn.ownerClass));
          }
        }
      }
      if (depth === 1 && this.at(":")) {
        this.i += 1;
        this.skipType();
        continue;
      }
      this.i += 1;
    }
  }

  readExpr(stopComma: boolean): { reads: string[]; call?: ScanCall; field?: string } {
    const reads: string[] = [];
    let call: ScanCall | undefined;
    let field: string | undefined;
    let paren = 0;
    let brace = 0;
    let bracket = 0;
    while (!this.eof()) {
      const t = this.cur()!;
      const flat = paren === 0 && brace === 0 && bracket === 0;
      if (flat && (t.v === ";" || t.v === "}" || (stopComma && t.v === ","))) break;
      if (t.v === "(") { paren += 1; this.i += 1; continue; }
      if (t.v === ")") {
        if (paren === 0) break;
        paren -= 1;
        this.i += 1;
        continue;
      }
      if (t.v === "{") { brace += 1; this.i += 1; continue; }
      if (t.v === "}") {
        if (brace === 0) break;
        brace -= 1;
        this.i += 1;
        continue;
      }
      if (t.v === "[") { bracket += 1; this.i += 1; continue; }
      if (t.v === "]") {
        if (bracket === 0) break;
        bracket -= 1;
        this.i += 1;
        continue;
      }
      if (t.t === "id" && t.v === "this" && this.toks[this.i + 1]?.v === "." && this.toks[this.i + 2]?.t === "id") {
        field = this.toks[this.i + 2].v;
        this.i += 3;
        continue;
      }
      if (t.t === "id" && !SKIP.has(t.v)) {
        const nxt = this.toks[this.i + 1];
        if (nxt?.v === "(" && !call) {
          const name = t.v;
          const line = t.line;
          this.i += 2;
          const argNames = this.readArgLists();
          call = { name, line, argNames, args: this.argText };
          continue;
        }
        if (nxt?.v === ".") {
          const member = this.toks[this.i + 2];
          if (member?.t === "id" && this.toks[this.i + 3]?.v === "(" && !call) {
            this.i += 4;
            const argNames = this.readArgLists();
            call = { name: member.v, line: member.line, argNames, recv: t.v, args: this.argText };
            continue;
          }
          reads.push(t.v);
          if (member?.t === "id") reads.push(`#prop:${t.v}.${member.v}`);
          this.i += 2;
          if (this.cur()?.t === "id") {
            field = this.cur()!.v;
            this.i += 1;
          }
          continue;
        }
        reads.push(t.v);
        this.i += 1;
        continue;
      }
      this.i += 1;
    }
    return { reads, call, field };
  }

  /** Caller has consumed the opening paren. Sets argText to each argument's short text. */
  readArgLists(): string[][] {
    const args: string[][] = [];
    const texts: string[] = [];
    let current: string[] = [];
    let text = "";
    let literal = "";
    let depth = 1;
    const finish = () => {
      if (!current.length && literal) current.push(`#lit:${literal}`);
      args.push(current);
      texts.push(text.trim().slice(0, 40));
      current = [];
      text = "";
      literal = "";
    };
    while (!this.eof() && depth > 0) {
      const tok = this.cur()!;
      const v = tok.v;
      if (tok.t === "op" && (v === "(" || v === "{" || v === "[")) {
        depth += 1;
        text += v;
        this.i += 1;
        continue;
      }
      if (tok.t === "op" && (v === ")" || v === "}" || v === "]")) {
        depth -= 1;
        this.i += 1;
        if (depth === 0) break;
        text += v;
        continue;
      }
      if (v === "," && depth === 1) {
        finish();
        this.i += 1;
        continue;
      }
      if (text.length < 60) text += tok.t === "id" && /[\w$]$/.test(text) ? ` ${tokText(tok)}` : tokText(tok);
      if (depth === 1 && tok.t === "id" && !SKIP.has(v)) {
        current.push(v);
        const member = this.toks[this.i + 2];
        if (this.toks[this.i + 1]?.v === "." && member?.t === "id" && this.toks[this.i + 3]?.v !== "(") current.push(`#prop:${v}.${member.v}`);
      }
      if (depth === 1 && (tok.t === "str" || tok.t === "num") && tok.s) literal = tok.s;
      if (depth === 1 && tok.t === "id" && (v === "true" || v === "false" || v === "null")) literal = v;
      this.i += 1;
    }
    if (current.length || args.length || text.trim() || literal) finish();
    this.argText = texts;
    return args;
  }

  looksLikeFunctionExpr(): boolean {
    const t = this.cur();
    if (!t) return false;
    if (t.v === "function") return true;
    if (t.v === "async" && (this.toks[this.i + 1]?.v === "function" || this.toks[this.i + 1]?.v === "(" || this.toks[this.i + 1]?.t === "id")) return true;
    if (t.v === "(" || t.v === "<") {
      const end = this.findArrow();
      return end;
    }
    if (t.t === "id" && this.toks[this.i + 1]?.v === "=>") return true;
    return false;
  }

  findArrow(): boolean {
    let i = this.i;
    if (this.toks[i]?.v === "<") {
      let d = 0;
      while (i < this.toks.length) {
        if (this.toks[i].v === "<") d += 1;
        else if (this.toks[i].v === ">") {
          d -= 1;
          i += 1;
          if (d === 0) break;
          continue;
        }
        i += 1;
      }
    }
    if (this.toks[i]?.v !== "(") return false;
    let d = 0;
    while (i < this.toks.length) {
      if (this.toks[i].v === "(") d += 1;
      else if (this.toks[i].v === ")") {
        d -= 1;
        i += 1;
        if (d === 0) break;
        continue;
      }
      i += 1;
    }
    return this.toks[i]?.v === "=>";
  }

  parseFunctionExpr(name: string, line: number, ownerClass?: string, parentId?: string): ScanFn {
    if (this.eat("async")) {
      /* keep going */
    }
    if (this.at("function")) {
      this.i += 1;
      if (this.cur()?.t === "id") this.i += 1;
      this.skipGenerics();
      const fn = this.makeFn(name, line, ownerClass, parentId);
      this.parseParams(fn);
      this.skipUntilBraceOrSemi();
      if (this.at("{")) this.walkBlock(fn);
      else fn.endLine = this.cur()?.line ?? line;
      return fn;
    }
    this.skipGenerics();
    const fn = this.makeFn(name, line, ownerClass, parentId);
    if (this.at("(")) this.parseParams(fn);
    else if (this.cur()?.t === "id") {
      const p = this.takeId()!;
      fn.params.push(this.freshVar(p.v, "param", p.line, fn.id, ownerClass));
    }
    if (!this.eat("=>")) {
      fn.endLine = this.cur()?.line ?? line;
      return fn;
    }
    if (this.at("{")) this.walkBlock(fn);
    else {
      const expr = this.readExpr(false);
      this.noteExpr(fn, expr, fn.returnVar.id, "return");
      fn.endLine = this.cur()?.line ?? line;
    }
    return fn;
  }

  skipUntilBraceOrSemi(): void {
    let paren = 0;
    while (!this.eof()) {
      const v = this.cur()!.v;
      if (paren === 0 && (v === "{" || v === ";")) return;
      if (v === "(") paren += 1;
      else if (v === ")") paren = Math.max(0, paren - 1);
      this.i += 1;
    }
  }

  noteExpr(fn: ScanFn, expr: { reads: string[]; call?: ScanCall; field?: string }, targetId: string | null, how: "assign" | "return" | "write", field?: string): void {
    const controls = this.controls();
    if (expr.call) fn.calls.push({ ...expr.call, ...(controls ? { controls } : {}) });
    const flow: ScanFlow = {
      line: expr.call?.line ?? fn.line,
      reads: expr.field ? [expr.field, ...expr.reads] : expr.reads,
      call: expr.call,
      ...(controls ? { controls } : {}),
    };
    if (how === "assign" && targetId) fn.assigns.push({ ...flow, targetId });
    else if (how === "return") fn.returns.push(flow);
    else if (how === "write" && field) fn.fieldWrites.push({ ...flow, field });
  }

  walkBlock(fn: ScanFn): void {
    if (!this.eat("{")) return;
    let depth = 1;
    while (!this.eof() && depth > 0) {
      const t = this.cur()!;
      if (t.v === "{") { depth += 1; this.i += 1; continue; }
      if (t.v === "}") {
        depth -= 1;
        if (depth === 0) fn.endLine = t.line;
        this.i += 1;
        continue;
      }
      if (depth >= 1 && (t.v === "function" || (t.v === "async" && this.toks[this.i + 1]?.v === "function"))) {
        const async = this.eat("async");
        this.eat("function");
        const name = this.takeId();
        const fnName = name?.v ?? "anonymous";
        const nested = this.makeFn(fnName, name?.line ?? t.line, fn.ownerClass, fn.id);
        this.skipGenerics();
        this.parseParams(nested);
        this.skipUntilBraceOrSemi();
        if (this.at("{")) this.walkBlock(nested);
        void async;
        continue;
      }
      if (depth >= 1 && (t.v === "const" || t.v === "let" || t.v === "var" || t.v === "using")) {
        this.parseBindings(fn, "local");
        continue;
      }
      if (CONDITION_KEYWORDS.has(t.v) && this.toks[this.i + 1]?.v === "(") {
        this.parseCondition(fn);
        continue;
      }
      if (t.v === "return") {
        this.i += 1;
        const expr = this.readExpr(false);
        this.noteExpr(fn, expr, null, "return");
        this.eat(";");
        continue;
      }
      if (t.v === "this" && this.toks[this.i + 1]?.v === "." && this.toks[this.i + 2]?.t === "id" && ASSIGN_OPS.has(this.toks[this.i + 3]?.v ?? "")) {
        const field = this.toks[this.i + 2].v;
        const op = this.toks[this.i + 3].v;
        this.i += 4;
        const expr = op === "++" || op === "--" ? { reads: [] as string[] } : this.readExpr(false);
        if (op !== "=") expr.reads = [field, ...expr.reads];
        this.noteExpr(fn, expr, null, "write", field);
        this.eat(";");
        continue;
      }
      const afterDot = this.toks[this.i - 1]?.v === ".";
      if (t.t === "id" && !SKIP.has(t.v) && !afterDot && this.toks[this.i + 1]?.v === "." && this.toks[this.i + 2]?.t === "id") {
        const base = t.v;
        const member = this.toks[this.i + 2];
        const op = this.toks[this.i + 3]?.v ?? "";
        if (op === "(") {
          this.i += 4;
          const argNames = this.readArgLists();
          const controls = this.controls();
          fn.calls.push({ name: member.v, line: member.line, argNames, recv: base, args: this.argText, ...(controls ? { controls } : {}) });
          continue;
        }
        if (ASSIGN_OPS.has(op)) {
          const prop = `${base}.${member.v}`;
          this.i += 4;
          const controls = this.controls();
          const self = op === "=" ? [] : [`#prop:${prop}`];
          if (op === "++" || op === "--") {
            (fn.propWrites ??= []).push({ line: member.line, prop, reads: self, ...(controls ? { controls } : {}) });
            this.eat(";");
            continue;
          }
          const expr = this.readExpr(false);
          if (expr.call) fn.calls.push({ ...expr.call, ...(controls ? { controls } : {}) });
          (fn.propWrites ??= []).push({
            line: member.line,
            prop,
            reads: [...self, ...(expr.field ? [expr.field] : []), ...expr.reads],
            ...(expr.call ? { call: expr.call } : {}),
            ...(controls ? { controls } : {}),
          });
          this.eat(";");
          continue;
        }
      }
      if (t.t === "id" && !SKIP.has(t.v) && !afterDot && ASSIGN_OPS.has(this.toks[this.i + 1]?.v ?? "")) {
        const name = t.v;
        const line = t.line;
        const op = this.toks[this.i + 1].v;
        this.i += 2;
        const local = fn.locals.find((v) => v.name === name) ?? fn.params.find((v) => v.name === name);
        const target = local ?? this.freshVar(name, "local", line, fn.id, fn.ownerClass);
        if (!local) fn.locals.push(target);
        const expr = op === "++" || op === "--" ? { reads: [] as string[] } : this.readExpr(false);
        if (op !== "=") expr.reads = [name, ...expr.reads];
        this.noteExpr(fn, expr, target.id, "assign");
        this.eat(";");
        continue;
      }
      if (t.t === "id" && !SKIP.has(t.v) && this.toks[this.i + 1]?.v === "(") {
        const name = t.v;
        const line = t.line;
        this.i += 2;
        const argNames = this.readArgLists();
        const controls = this.controls();
        fn.calls.push({ name, line, argNames, args: this.argText, ...(controls ? { controls } : {}) });
        continue;
      }
      this.i += 1;
    }
  }

  parseBindings(owner: ScanFn | null, kind: "local" | "global", ownerClass?: string): void {
    this.i += 1; // const/let/var/using
    const guard = this.i + 1;
    while (!this.eof()) {
      if (this.at("{") || this.at("[")) {
        this.skipBalanced(this.cur()!.v, this.cur()!.v === "{" ? "}" : "]");
      }
      const name = this.takeId();
      if (this.at(":")) {
        this.i += 1;
        this.skipType();
      }
      if (this.at("=")) {
        this.i += 1;
        if (name && this.looksLikeFunctionExpr()) {
          this.parseFunctionExpr(name.v, name.line, ownerClass, owner?.id);
        } else if (name && this.at("{")) {
          this.parseObjectLiteral(owner, name.v, ownerClass);
          const variable = this.freshVar(name.v, kind === "global" ? "global" : "local", name.line, owner?.id, ownerClass);
          if (owner) owner.locals.push(variable);
          else this.scan.globals.push(variable);
        } else {
          const expr = this.readExpr(true);
          if (name) {
            const variable = this.freshVar(name.v, kind === "global" ? "global" : "local", name.line, owner?.id, ownerClass);
            if (owner) {
              owner.locals.push(variable);
              this.noteExpr(owner, expr, variable.id, "assign");
            } else {
              this.scan.globals.push(variable);
            }
          } else if (expr.call && owner) owner.calls.push(expr.call);
        }
      } else if (name && !owner) {
        this.scan.globals.push(this.freshVar(name.v, "global", name.line));
      } else if (name && owner) {
        owner.locals.push(this.freshVar(name.v, "local", name.line, owner.id, ownerClass));
      }
      if (!this.eat(",")) break;
      if (this.i < guard) break;
    }
    this.eat(";");
  }

  parseFunctionDecl(ownerClass?: string, parentId?: string): void {
    this.eat("async");
    if (!this.eat("function")) return;
    this.eat("*");
    const name = this.takeId();
    const fn = this.makeFn(name?.v ?? "anonymous", name?.line ?? this.cur()?.line ?? 1, ownerClass, parentId);
    this.skipGenerics();
    this.parseParams(fn);
    this.skipUntilBraceOrSemi();
    if (this.at("{")) this.walkBlock(fn);
    else fn.endLine = this.cur()?.line ?? fn.line;
  }

  parseClass(tag: ScanClass["tag"]): void {
    this.i += 1;
    const nameTok = this.takeId();
    const name = nameTok?.v ?? "anonymous";
    const line = nameTok?.line ?? this.cur()?.line ?? 1;
    const cls: ScanClass = { name, line, endLine: line, tag, fields: [] };
    this.classes.push(cls);
    while (!this.eof() && !this.at("{") && !this.at(";")) this.i += 1;
    if (!this.eat("{")) return;
    let depth = 1;
    while (!this.eof() && depth > 0) {
      const t = this.cur()!;
      if (t.v === "{") { depth += 1; this.i += 1; continue; }
      if (t.v === "}") {
        depth -= 1;
        if (depth === 0) cls.endLine = t.line;
        this.i += 1;
        continue;
      }
      if (depth !== 1) { this.i += 1; continue; }
      while (this.cur()?.t === "id" && MODIFIER.has(this.cur()!.v)) this.i += 1;
      if (this.at("*")) this.i += 1;
      const member = this.cur();
      if (!member || member.t !== "id") { this.i += 1; continue; }
      const ahead = this.toks[this.i + 1]?.v;
      if (ahead === "(" || ahead === "<") {
        const methodName = member.v;
        const methodLine = member.line;
        this.i += 1;
        const fn = this.makeFn(methodName, methodLine, name);
        this.skipGenerics();
        this.parseParams(fn);
        this.skipUntilBraceOrSemi();
        if (this.at("{")) this.walkBlock(fn);
        else fn.endLine = this.cur()?.line ?? methodLine;
        this.eat(";");
        continue;
      }
      if (ahead === "=") {
        this.i += 1;
        this.i += 1;
        if (this.looksLikeFunctionExpr()) this.parseFunctionExpr(member.v, member.line, name);
        else {
          cls.fields.push(this.freshVar(member.v, "field", member.line, undefined, name));
          this.readExpr(false);
        }
        this.eat(";");
        continue;
      }
      if (ahead === ";" || ahead === "?" || ahead === ":") {
        cls.fields.push(this.freshVar(member.v, "field", member.line, undefined, name));
        this.i += 1;
        if (this.at("?")) this.i += 1;
        if (this.at(":")) {
          this.i += 1;
          this.skipType();
        }
        if (this.at("=")) {
          this.i += 1;
          this.readExpr(false);
        }
        this.eat(";");
        continue;
      }
      this.i += 1;
    }
  }

  parseFile(): FileScan {
    while (!this.eof()) {
      const start = this.i;
      this.eat("export");
      this.eat("default");
      if (this.at("declare")) this.i += 1;
      if (this.at("import")) {
        while (!this.eof() && !this.at(";") && !this.at("}")) this.i += 1;
        this.eat(";");
      } else if (this.at("class")) this.parseClass("class");
      else if (this.at("interface")) this.parseClass("interface");
      else if (this.at("enum")) this.parseClass("enum");
      else if (this.at("async") && this.toks[this.i + 1]?.v === "function") this.parseFunctionDecl();
      else if (this.at("function")) this.parseFunctionDecl();
      else if (this.at("const") || this.at("let") || this.at("var") || this.at("using")) this.parseBindings(null, "global");
      else this.i += 1;
      if (this.i === start) this.i += 1;
    }
    this.scan.classes = this.classes;
    this.scan.functions = this.functions;
    return this.scan;
  }
}

function scanJavaScript(text: string): FileScan {
  return new Parser(tokenize(text)).parseFile();
}

function scanPython(text: string): FileScan {
  const scan = emptyScan();
  const lines = text.split("\n");
  interface Frame { kind: "class" | "fn"; indent: number; cls?: ScanClass; fn?: ScanFn }
  const stack: Frame[] = [];
  let seq = 0;
  const closeTo = (indent: number, lineNo: number) => {
    while (stack.length && indent <= stack[stack.length - 1].indent) {
      const frame = stack.pop()!;
      if (frame.fn) frame.fn.endLine = Math.max(frame.fn.line, lineNo - 1);
      if (frame.cls) frame.cls.endLine = Math.max(frame.cls.line, lineNo - 1);
    }
  };
  const currentFn = () => [...stack].reverse().find((f) => f.fn)?.fn;
  const currentClass = () => [...stack].reverse().find((f) => f.cls)?.cls;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const code = raw.replace(/#.*$/, "");
    if (!code.trim()) continue;
    const indent = raw.match(/^ */)?.[0].length ?? 0;
    closeTo(indent, i + 1);
    const line = code.trim();
    const classMatch = /^class\s+([A-Za-z_]\w*)/.exec(line);
    if (classMatch) {
      const cls: ScanClass = { name: classMatch[1], line: i + 1, endLine: i + 1, tag: "class", fields: [] };
      scan.classes.push(cls);
      stack.push({ kind: "class", indent, cls });
      continue;
    }
    const defMatch = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(line);
    if (defMatch) {
      seq += 1;
      const owner = currentClass();
      const parent = currentFn();
      const id = `fn:${owner ? `${owner.name}.` : ""}${defMatch[1]}:${i + 1}:${seq}`;
      const fn: ScanFn = {
        id, name: defMatch[1], line: i + 1, endLine: i + 1,
        ownerClass: owner?.name, parentId: parent?.id,
        params: [], locals: [],
        returnVar: { id: `return:${id}`, name: "(return)", kind: "return", line: i + 1, functionId: id, ownerClass: owner?.name },
        calls: [], assigns: [], returns: [], fieldWrites: [],
      };
      for (const part of defMatch[2].split(",")) {
        const pname = part.trim().split(/[:=]/)[0]?.replace(/^\*+/, "").trim();
        if (!pname || pname === "self" || pname === "cls") continue;
        fn.params.push({ id: `param:${pname}:${i + 1}:${seq}`, name: pname, kind: "param", line: i + 1, functionId: id, ownerClass: owner?.name });
      }
      scan.functions.push(fn);
      stack.push({ kind: "fn", indent, fn });
      continue;
    }
    const selfAssign = /^self\.([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line);
    if (selfAssign) {
      const fn = currentFn();
      const cls = currentClass();
      if (cls && !cls.fields.some((f) => f.name === selfAssign[1])) {
        cls.fields.push({ id: `field:${selfAssign[1]}:${i + 1}`, name: selfAssign[1], kind: "field", line: i + 1, ownerClass: cls.name });
      }
      if (fn) {
        const reads = identsIn(selfAssign[2]);
        fn.fieldWrites.push({ line: i + 1, field: selfAssign[1], reads });
      }
      continue;
    }
    const assign = /^([A-Za-z_]\w*)\s*(?::[^=]+)?=(?!=)\s*(.+)$/.exec(line);
    if (!assign) {
      const call = /^([A-Za-z_]\w*)\s*\((.*)\)\s*$/.exec(line);
      const fn = currentFn();
      if (call && fn) fn.calls.push({ name: call[1], line: i + 1, argNames: [identsIn(call[2])] });
      const ret = /^return\s+(.+)$/.exec(line);
      if (ret && fn) fn.returns.push({ line: i + 1, reads: identsIn(ret[1]) });
      continue;
    }
    const fn = currentFn();
    const reads = identsIn(assign[2]);
    const callName = /^([A-Za-z_]\w*)\s*\(/.exec(assign[2]);
    if (fn) {
      const local: ScanVar = { id: `local:${assign[1]}:${i + 1}:${seq}`, name: assign[1], kind: "local", line: i + 1, functionId: fn.id, ownerClass: fn.ownerClass };
      fn.locals.push(local);
      fn.assigns.push({
        line: i + 1, targetId: local.id, reads,
        call: callName ? { name: callName[1], line: i + 1, argNames: [identsIn(assign[2])] } : undefined,
      });
      if (callName) fn.calls.push({ name: callName[1], line: i + 1, argNames: [identsIn(assign[2])] });
    } else if (!currentClass()) {
      scan.globals.push({ id: `global:${assign[1]}:${i + 1}`, name: assign[1], kind: "global", line: i + 1 });
    }
  }
  closeTo(0, lines.length + 1);
  return scan;
}

function identsIn(expr: string): string[] {
  return [...expr.matchAll(/\b[A-Za-z_]\w*\b/g)].map((m) => m[0]).filter((n) => !SKIP.has(n) && n !== "self" && n !== "cls");
}

function scanBraceLang(text: string, spec: { classRe: RegExp; fnRe: RegExp; methodRe: RegExp; varRe: RegExp; methodAtRoot?: boolean }): FileScan {
  const scan = emptyScan();
  const lines = text.split("\n");
  let depth = 0;
  let current: ScanFn | null = null;
  let currentClass = "";
  let classDepth = -1;
  let fnDepth = -1;
  let seq = 0;
  const classesAt = new Map<number, ScanClass>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const trimmed = line.replace(/\/\/.*$/, "").trim();
    if (depth === (currentClass ? classDepth + 1 : 0)) {
      const classMatch = spec.classRe.exec(trimmed);
      const className = classMatch?.[1] || classMatch?.[2];
      if (className) {
        const cls: ScanClass = { name: className, line: i + 1, endLine: i + 1, tag: "class", fields: [] };
        scan.classes.push(cls);
        currentClass = cls.name;
        classDepth = depth;
        classesAt.set(depth, cls);
      }
      const rootMethod = spec.methodAtRoot && depth === 0 ? spec.methodRe.exec(trimmed) : null;
      const methodMatch = !rootMethod && currentClass ? spec.methodRe.exec(trimmed) : null;
      const fnMatch = rootMethod || methodMatch ? null : spec.fnRe.exec(trimmed);
      const hit = rootMethod ?? methodMatch ?? fnMatch;
      if (hit) {
        seq += 1;
        const owner = rootMethod ? hit[1] : currentClass;
        const name = rootMethod ? hit[2] : hit[1];
        const paramSrc = rootMethod ? hit[3] : hit[2];
        const id = `fn:${owner ? `${owner}.` : ""}${name}:${i + 1}:${seq}`;
        const params = (paramSrc ?? "").split(",").map((p) => p.trim().split(/\s+/).pop()?.replace(/[^\w]/g, "") ?? "").filter((p) => p && p !== "self" && !SKIP.has(p));
        const fn: ScanFn = {
          id, name, line: i + 1, endLine: i + 1,
          ownerClass: owner || undefined,
          params: [], locals: [],
          returnVar: { id: `return:${id}`, name: "(return)", kind: "return", line: i + 1, functionId: id, ownerClass: owner || undefined },
          calls: [], assigns: [], returns: [], fieldWrites: [],
        };
        params.forEach((pname, pi) => {
          fn.params.push({ id: `param:${pname}:${i + 1}:${pi}`, name: pname, kind: "param", line: i + 1, functionId: id, ownerClass: fn.ownerClass });
        });
        scan.functions.push(fn);
        current = fn;
        fnDepth = depth;
      }
    }
    if (current && depth === fnDepth + 1) {
      const varMatch = spec.varRe.exec(trimmed);
      const varName = varMatch?.[1] || varMatch?.[2];
      if (varName) {
        current.locals.push({ id: `local:${varName}:${i + 1}`, name: varName, kind: "local", line: i + 1, functionId: current.id, ownerClass: current.ownerClass });
      }
      const ret = /^return\s+(.+)/.exec(trimmed);
      if (ret) current.returns.push({ line: i + 1, reads: identsIn(ret[1]) });
    }
    if (!current && !currentClass && depth === 0) {
      const varMatch = spec.varRe.exec(trimmed);
      const varName = varMatch?.[1] || varMatch?.[2];
      if (varName) scan.globals.push({ id: `global:${varName}:${i + 1}`, name: varName, kind: "global", line: i + 1 });
    }
    for (const ch of line) {
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth = Math.max(0, depth - 1);
        if (current && depth === fnDepth) {
          current.endLine = i + 1;
          current = null;
          fnDepth = -1;
        }
        if (currentClass && depth === classDepth) {
          const cls = classesAt.get(classDepth);
          if (cls) cls.endLine = i + 1;
          currentClass = classesAt.get(depth)?.name ?? "";
          classDepth = currentClass ? [...classesAt.keys()].filter((d) => d < depth).pop() ?? -1 : -1;
        }
      }
    }
  }
  return scan;
}

function scanKotlin(text: string): FileScan {
  return scanBraceLang(text, {
    classRe: /^(?:(?:public|private|protected|internal|open|abstract|data|sealed|enum|annotation)\s+)*(?:class|interface|object)\s+([A-Za-z_]\w*)/,
    fnRe: /^(?:(?:public|private|protected|internal|open|override|suspend|inline)\s+)*fun\s+(?:<[^>]+>\s+)?([A-Za-z_]\w*)\s*\(([^)]*)\)/,
    methodRe: /^(?:(?:public|private|protected|internal|open|override|suspend|inline)\s+)*fun\s+(?:<[^>]+>\s+)?([A-Za-z_]\w*)\s*\(([^)]*)\)/,
    varRe: /^(?:(?:public|private|protected|internal|const)\s+)*(?:val|var)\s+([A-Za-z_]\w*)/,
  });
}

function scanJava(text: string): FileScan {
  return scanBraceLang(text, {
    classRe: /^(?:(?:public|private|protected|abstract|final|static|sealed)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_]\w*)/,
    fnRe: /^(?:(?:public|private|protected|static|final|synchronized|native|abstract|default)\s+)+(?:[\w.<>,\[\]?]+\s+)+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:throws\s+[^{]+)?\{?$/,
    methodRe: /^(?:(?:public|private|protected|static|final|synchronized|native|abstract|default)\s+)+(?:[\w.<>,\[\]?]+\s+)+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:throws\s+[^{]+)?\{?$/,
    varRe: /^(?:(?:public|private|protected|static|final)\s+)*(?:[\w.<>,\[\]]+)\s+([A-Za-z_]\w*)\s*(?:=|;)/,
  });
}

function scanCSharp(text: string): FileScan {
  return scanBraceLang(text, {
    classRe: /^(?:(?:public|private|protected|internal|abstract|sealed|static|partial)\s+)*(?:class|interface|struct|record|enum)\s+([A-Za-z_]\w*)/,
    fnRe: /^(?:(?:public|private|protected|internal|static|virtual|override|async|partial)\s+)+(?:[\w.<>,\[\]?]+\s+)+([A-Za-z_]\w*)\s*\(([^)]*)\)/,
    methodRe: /^(?:(?:public|private|protected|internal|static|virtual|override|async|partial)\s+)+(?:[\w.<>,\[\]?]+\s+)+([A-Za-z_]\w*)\s*\(([^)]*)\)/,
    varRe: /^(?:(?:public|private|protected|internal|static|readonly|const)\s+)*(?:var|[\w.<>,\[\]]+)\s+([A-Za-z_]\w*)\s*(?:=|;)/,
  });
}

function scanCFamily(text: string): FileScan {
  return scanBraceLang(text, {
    classRe: /^(?:typedef\s+)?(?:struct|class|enum|union)\s+([A-Za-z_]\w*)|^class\s+([A-Za-z_]\w*)/,
    fnRe: /^(?:[\w*&\s]+)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:const\s*)?\{?$/,
    methodRe: /^(?:[\w*&\s:]+)::([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:const\s*)?\{?$/,
    varRe: /^(?:(?:static|const|volatile|extern|auto|register)\s+)*(?:[\w*]+)\s+([A-Za-z_]\w*)\s*(?:=|;)/,
  });
}

function scanGo(text: string): FileScan {
  return scanBraceLang(text, {
    classRe: /^type\s+([A-Za-z_]\w*)\s+(?:struct|interface)\b/,
    fnRe: /^func\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/,
    methodRe: /^func\s+\(\s*[A-Za-z_]\w*\s+\*?([A-Za-z_]\w*)\s*\)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/,
    methodAtRoot: true,
    varRe: /^(?:var|const)\s+([A-Za-z_]\w*)\b|^([A-Za-z_]\w*)\s*:=/,
  });
}

function scanRust(text: string): FileScan {
  return scanBraceLang(text, {
    classRe: /^(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)|^(?:pub(?:\([^)]*\))?\s+)?impl(?:<[^>]+>)?\s+(?:[A-Za-z_]\w+\s+for\s+)?([A-Za-z_]\w*)/,
    fnRe: /^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\(([^)]*)\)/,
    methodRe: /^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\(([^)]*)\)/,
    varRe: /^let\s+(?:mut\s+)?([A-Za-z_]\w*)/,
  });
}

const LUA_SKIP = new Set([
  ...SKIP,
  "local", "then", "elseif", "until", "repeat", "and", "or", "not", "nil", "true", "false",
  "endfunction", "end", "do", "in", "pairs", "ipairs", "require", "module", "setmetatable", "getmetatable",
]);

/** Strip Lua short comments and roughly blank long comments for line scanning. */
function luaStripComments(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "-" && text[i + 1] === "-") {
      if (text[i + 2] === "[") {
        const eq = text.slice(i + 3).match(/^=*/)?.[0] ?? "";
        const close = `]${eq}]`;
        const start = i + 3 + eq.length;
        if (text[i + 2 + 1 + eq.length] === "[") {
          const end = text.indexOf(close, start + 1);
          const chunk = end >= 0 ? text.slice(i, end + close.length) : text.slice(i);
          out += chunk.replace(/[^\n]/g, " ");
          i = end >= 0 ? end + close.length : text.length;
          continue;
        }
      }
      while (i < text.length && text[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }
    if (text[i] === "'" || text[i] === '"') {
      const q = text[i];
      out += q;
      i += 1;
      while (i < text.length && text[i] !== q) {
        if (text[i] === "\\") {
          out += text[i] + (text[i + 1] ?? "");
          i += 2;
          continue;
        }
        out += text[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < text.length) {
        out += text[i];
        i += 1;
      }
      continue;
    }
    out += text[i];
    i += 1;
  }
  return out;
}

function luaIdents(expr: string): string[] {
  return [...expr.matchAll(/\b[A-Za-z_]\w*\b/g)].map((m) => m[0]).filter((n) => !LUA_SKIP.has(n) && n !== "self");
}

function luaEnsureClass(scan: FileScan, name: string, line: number): ScanClass {
  let cls = scan.classes.find((c) => c.name === name);
  if (!cls) {
    cls = { name, line, endLine: line, tag: "class", fields: [] };
    scan.classes.push(cls);
  }
  return cls;
}

/**
 * Lua uses `function` / `end` (not braces). Methods look like `function Cart:add(...)`.
 * Tables used as classes (`Cart = {}` + methods) become ScanClass owners.
 */
function scanLua(text: string): FileScan {
  const scan = emptyScan();
  const lines = luaStripComments(text).split("\n");
  interface Frame { kind: "fn"; depth: number; fn: ScanFn }
  const stack: Frame[] = [];
  let depth = 0;
  let seq = 0;

  const openDelta = (line: string): number => {
    let d = 0;
    for (const m of line.matchAll(/\b(function|if|for|while|repeat)\b/g)) {
      if (m[1] === "function" || m[1] === "if" || m[1] === "for" || m[1] === "while" || m[1] === "repeat") d += 1;
    }
    // `do` opens a block when not part of for/while ... do on same structural open already counted via for/while.
    // Count standalone `do` / `then` is tied to if — if already counted.
    for (const m of line.matchAll(/\bdo\b/g)) {
      // for x=1,2 do  → for already +1; the do shouldn't double. Heuristic: only bare do.
      if (!/\b(for|while)\b/.test(line)) d += 1;
      void m;
    }
    for (const _ of line.matchAll(/\bend\b/g)) d -= 1;
    for (const _ of line.matchAll(/\buntil\b/g)) d -= 1;
    return d;
  };

  const currentFn = () => stack[stack.length - 1]?.fn;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const line = raw.trim();
    if (!line) {
      depth += openDelta(raw);
      continue;
    }
    const lineNo = i + 1;

    const methodMatch = /^(?:local\s+)?function\s+([A-Za-z_]\w*)\s*([:.])\s*([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(line);
    const localFnMatch = !methodMatch ? /^local\s+function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(line) : null;
    const fnMatch = !methodMatch && !localFnMatch ? /^function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(line) : null;
    const assignFnMatch = !methodMatch && !localFnMatch && !fnMatch
      ? /^(?:local\s+)?([A-Za-z_]\w*)\s*=\s*function\s*\(([^)]*)\)/.exec(line)
      : null;

    const startFn = (name: string, paramsSrc: string, owner?: string) => {
      seq += 1;
      const id = `fn:${owner ? `${owner}.` : ""}${name}:${lineNo}:${seq}`;
      const params = paramsSrc.split(",").map((p) => p.trim()).filter((p) => p && p !== "..." && p !== "self" && !LUA_SKIP.has(p));
      const parent = currentFn();
      const fn: ScanFn = {
        id,
        name,
        line: lineNo,
        endLine: lineNo,
        ownerClass: owner,
        parentId: parent?.id,
        params: params.map((pname, pi) => ({
          id: `param:${pname}:${lineNo}:${pi}`,
          name: pname,
          kind: "param",
          line: lineNo,
          functionId: id,
          ownerClass: owner,
        })),
        locals: [],
        returnVar: { id: `return:${id}`, name: "(return)", kind: "return", line: lineNo, functionId: id, ownerClass: owner },
        calls: [],
        assigns: [],
        returns: [],
        fieldWrites: [],
        propWrites: [],
      };
      scan.functions.push(fn);
      // function keyword itself opens a block; depth bump below includes it.
      stack.push({ kind: "fn", depth: depth + 1, fn });
    };

    if (methodMatch) {
      const owner = methodMatch[1];
      const name = methodMatch[3];
      luaEnsureClass(scan, owner, lineNo);
      startFn(name, methodMatch[4] ?? "", owner);
    } else if (localFnMatch) {
      startFn(localFnMatch[1], localFnMatch[2] ?? "");
    } else if (fnMatch) {
      startFn(fnMatch[1], fnMatch[2] ?? "");
    } else if (assignFnMatch) {
      startFn(assignFnMatch[1], assignFnMatch[2] ?? "");
    }

    const fn = currentFn();
    if (fn && stack[stack.length - 1] && depth >= stack[stack.length - 1].depth) {
      const selfField = /^self\.([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line);
      if (selfField) {
        const cls = fn.ownerClass ? luaEnsureClass(scan, fn.ownerClass, lineNo) : undefined;
        if (cls && !cls.fields.some((f) => f.name === selfField[1])) {
          cls.fields.push({ id: `field:${selfField[1]}:${lineNo}`, name: selfField[1], kind: "field", line: lineNo, ownerClass: cls.name });
        }
        fn.fieldWrites.push({ line: lineNo, field: selfField[1], reads: luaIdents(selfField[2]) });
      } else {
        const localAssign = /^local\s+([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line);
        const plainAssign = !localAssign ? /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line) : null;
        const assign = localAssign ?? plainAssign;
        if (assign && !assign[0].includes("function")) {
          const reads = luaIdents(assign[2]);
          const callName = /^([A-Za-z_]\w*)\s*\(/.exec(assign[2]);
          const methodCall = /^([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)\s*\(/.exec(assign[2]);
          const call = methodCall
            ? { name: methodCall[2], line: lineNo, argNames: [luaIdents(assign[2])], recv: methodCall[1] }
            : callName
              ? { name: callName[1], line: lineNo, argNames: [luaIdents(assign[2])] }
              : undefined;
          if (localAssign) {
            const local: ScanVar = { id: `local:${assign[1]}:${lineNo}:${seq}`, name: assign[1], kind: "local", line: lineNo, functionId: fn.id, ownerClass: fn.ownerClass };
            fn.locals.push(local);
            fn.assigns.push({ line: lineNo, targetId: local.id, reads, call });
          } else {
            fn.assigns.push({
              line: lineNo,
              targetId: `local:${assign[1]}:${lineNo}:${seq}`,
              reads,
              call,
            });
            if (!fn.locals.some((l) => l.name === assign[1]) && !fn.params.some((p) => p.name === assign[1])) {
              fn.locals.push({ id: `local:${assign[1]}:${lineNo}:${seq}`, name: assign[1], kind: "local", line: lineNo, functionId: fn.id, ownerClass: fn.ownerClass });
            }
          }
          if (call) fn.calls.push(call);
        } else {
          const ret = /^return\b(.*)$/.exec(line);
          if (ret) fn.returns.push({ line: lineNo, reads: luaIdents(ret[1] || "") });
          const methodCall = /^([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)\s*\((.*)\)\s*$/.exec(line);
          const call = !methodCall ? /^([A-Za-z_]\w*)\s*\((.*)\)\s*$/.exec(line) : null;
          if (methodCall) fn.calls.push({ name: methodCall[2], line: lineNo, argNames: [luaIdents(methodCall[3])], recv: methodCall[1] });
          else if (call) fn.calls.push({ name: call[1], line: lineNo, argNames: [luaIdents(call[2])] });
        }
      }
    } else if (!fn) {
      const table = /^(?:local\s+)?([A-Za-z_]\w*)\s*=\s*\{\s*\}?\s*$/.exec(line);
      if (table) {
        luaEnsureClass(scan, table[1], lineNo);
        scan.globals.push({ id: `global:${table[1]}:${lineNo}`, name: table[1], kind: "global", line: lineNo });
      } else {
        const globalAssign = /^(?:local\s+)?([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line);
        if (globalAssign && !globalAssign[0].includes("function")) {
          addLuaGlobal(scan, globalAssign[1], lineNo);
        }
      }
    }

    depth += openDelta(raw);
    while (stack.length && depth < stack[stack.length - 1].depth) {
      const frame = stack.pop()!;
      frame.fn.endLine = Math.max(frame.fn.line, lineNo);
      if (frame.fn.ownerClass) {
        const cls = scan.classes.find((c) => c.name === frame.fn.ownerClass);
        if (cls) cls.endLine = Math.max(cls.endLine, frame.fn.endLine);
      }
    }
  }
  while (stack.length) {
    const frame = stack.pop()!;
    frame.fn.endLine = Math.max(frame.fn.line, lines.length);
  }
  return scan;
}

function addLuaGlobal(scan: FileScan, name: string, line: number): void {
  if (scan.globals.some((g) => g.name === name)) return;
  scan.globals.push({ id: `global:${name}:${line}`, name, kind: "global", line });
}

interface IndexedFile {
  filePath: string;
  scan: FileScan;
  fnByLocal: Map<string, string>;
  varByLocal: Map<string, string>;
}

/** The same call can be recorded twice (statement and expression); keep one per line and name. */
function dedupeCalls(calls: ScanCall[]): ScanCall[] {
  const seen = new Set<string>();
  return calls.filter((c) => {
    const key = `${c.recv ?? ""}.${c.name}:${c.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function gid(filePath: string, local: string): string {
  return `${filePath}::${local}`;
}

export interface SymbolGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  dataFlow: DataFlowGraph;
}

export type SourceScanner = (filePath: string, text: string) => FileScan;

export function buildSymbolGraph(
  files: Array<{ filePath: string; text: string }>,
  options?: { scan?: SourceScanner },
): SymbolGraph {
  const scan = options?.scan ?? scanSource;
  const indexed: IndexedFile[] = files.map((file) => ({
    filePath: file.filePath,
    scan: scan(file.filePath, file.text),
    fnByLocal: new Map(),
    varByLocal: new Map(),
  }));

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const variables: DataFlowVariable[] = [];
  const functions: DataFlowFunction[] = [];
  const flowEdges: DataFlowEdge[] = [];
  const fnById = new Map<string, ScanFn & { filePath: string }>();
  const vars = new Map<string, DataFlowVariable>();

  const addVar = (filePath: string, v: ScanVar): string => {
    const id = gid(filePath, v.id);
    if (vars.has(id)) return id;
    const variable: DataFlowVariable = {
      id,
      name: v.name,
      kind: v.kind,
      ...(v.functionId ? { functionId: gid(filePath, v.functionId) } : {}),
      ...(v.ownerClass ? { ownerClass: v.ownerClass } : {}),
      filePath,
      line: v.line,
    };
    vars.set(id, variable);
    variables.push(variable);
    if (v.kind === "return" || v.kind === "literal") return id;
    const scope = v.ownerClass && v.kind === "field" ? v.ownerClass : v.kind;
    nodes.push({
      id,
      type: "variable",
      name: v.name,
      filePath,
      lineRange: [v.line, v.line],
      summary: `${v.kind} ${v.name}`,
      tags: [scope, v.kind],
      complexity: "simple",
    });
    return id;
  };

  for (const file of indexed) {
    const fileId = `file:${file.filePath}`;
    for (const cls of file.scan.classes) {
      const id = `class:${file.filePath}:${cls.name}:${cls.line}`;
      nodes.push({
        id,
        type: "class",
        name: cls.name,
        filePath: file.filePath,
        lineRange: [cls.line, cls.endLine],
        summary: `${cls.tag} ${cls.name}`,
        tags: [cls.tag],
        complexity: cls.fields.length > 6 ? "moderate" : "simple",
      });
      edges.push({ source: fileId, target: id, type: "contains", direction: "forward", weight: 1 });
      for (const field of cls.fields) {
        const vid = addVar(file.filePath, field);
        file.varByLocal.set(field.id, vid);
        if (field.kind !== "return") edges.push({ source: id, target: vid, type: "contains", direction: "forward", weight: 1 });
      }
    }
    for (const fn of file.scan.functions) {
      const id = gid(file.filePath, fn.id);
      file.fnByLocal.set(fn.id, id);
      fnById.set(id, { ...fn, filePath: file.filePath });
      const label = fn.ownerClass ? `${fn.ownerClass}.${fn.name}` : fn.name;
      nodes.push({
        id,
        type: "function",
        name: label,
        filePath: file.filePath,
        lineRange: [fn.line, fn.endLine],
        summary: `${label}(${fn.params.map((p) => p.name).join(", ")})`,
        tags: fn.ownerClass ? ["method", fn.ownerClass] : ["function"],
        complexity: fn.locals.length + fn.calls.length > 8 ? "moderate" : "simple",
      });
      const parent = fn.parentId
        ? gid(file.filePath, fn.parentId)
        : fn.ownerClass
          ? `class:${file.filePath}:${fn.ownerClass}:${file.scan.classes.find((c) => c.name === fn.ownerClass)?.line ?? fn.line}`
          : fileId;
      const parentId = fn.ownerClass && !fn.parentId
        ? (nodes.find((n) => n.type === "class" && n.name === fn.ownerClass && n.filePath === file.filePath)?.id ?? fileId)
        : parent;
      edges.push({ source: parentId, target: id, type: "contains", direction: "forward", weight: 1 });
      for (const v of [...fn.params, ...fn.locals, fn.returnVar]) {
        const vid = addVar(file.filePath, { ...v, functionId: fn.id });
        file.varByLocal.set(v.id, vid);
        if (v.kind !== "return") edges.push({ source: id, target: vid, type: "contains", direction: "forward", weight: 1 });
      }
    }
    for (const g of file.scan.globals) {
      const vid = addVar(file.filePath, g);
      file.varByLocal.set(g.id, vid);
      if (g.kind !== "return") edges.push({ source: fileId, target: vid, type: "contains", direction: "forward", weight: 1 });
    }
  }

  /** One variable per object property that is ever set, e.g. "game.lives", shared across files. */
  const propVars = new Map<string, string>();
  for (const file of indexed) {
    const writes = [...(file.scan.globalPropWrites ?? []), ...file.scan.functions.flatMap((fn) => fn.propWrites ?? [])];
    for (const w of writes) {
      if (propVars.has(w.prop)) continue;
      const dot = w.prop.indexOf(".");
      const vid = addVar(file.filePath, { id: `field:${w.prop}:${w.line}`, name: w.prop.slice(dot + 1), kind: "field", line: w.line, ownerClass: w.prop.slice(0, dot) });
      const node = nodes.find((n) => n.id === vid);
      if (node) {
        node.name = w.prop;
        node.summary = `property ${w.prop}`;
      }
      edges.push({ source: `file:${file.filePath}`, target: vid, type: "contains", direction: "forward", weight: 1 });
      propVars.set(w.prop, vid);
    }
  }

  /** Object literal methods: "game.endGame" -> the function stored there. */
  const methodByProp = new Map<string, string>();
  for (const file of indexed) {
    for (const m of file.scan.propMethods ?? []) {
      if (methodByProp.has(m.prop)) continue;
      const local = m.fnId ?? file.scan.functions.find((fn) => fn.name === m.fnName)?.id;
      const id = local ? file.fnByLocal.get(local) : undefined;
      if (id) methodByProp.set(m.prop, id);
    }
  }

  const byName = new Map<string, string[]>();
  for (const [id, fn] of fnById) {
    const list = byName.get(fn.name) ?? [];
    list.push(id);
    byName.set(fn.name, list);
  }

  const resolveFn = (filePath: string, from: ScanFn, name: string, recv?: string): { id: string; resolution: DataFlowCall["resolution"] } | null => {
    if (recv && recv !== "this") {
      const method = methodByProp.get(`${recv}.${name}`);
      if (method) return { id: method, resolution: "typed" };
    }
    const sameClass = [...fnById.entries()].filter(([, fn]) => fn.filePath === filePath && fn.ownerClass && fn.ownerClass === from.ownerClass && fn.name === name);
    if (sameClass.length === 1) return { id: sameClass[0][0], resolution: "owner" };
    const sameFile = [...fnById.entries()].filter(([, fn]) => fn.filePath === filePath && fn.name === name);
    if (sameFile.length === 1) return { id: sameFile[0][0], resolution: "file" };
    const project = byName.get(name) ?? [];
    if (project.length === 1) return { id: project[0], resolution: "project" };
    return null;
  };

  const lookupVar = (file: IndexedFile, fn: ScanFn, name: string): string | undefined => {
    const local = [...fn.params, ...fn.locals].reverse().find((v) => v.name === name);
    if (local) return file.varByLocal.get(local.id);
    if (fn.ownerClass) {
      const field = file.scan.classes.find((c) => c.name === fn.ownerClass)?.fields.find((f) => f.name === name);
      if (field) return file.varByLocal.get(field.id);
    }
    const global = [...file.scan.globals].reverse().find((v) => v.name === name);
    if (global) return file.varByLocal.get(global.id);
    for (const other of indexed) {
      const field = other.scan.classes.flatMap((c) => c.fields).filter((f) => f.name === name);
      if (field.length === 1) return other.varByLocal.get(field[0].id);
    }
    return undefined;
  };

  const pushFlow = (edge: DataFlowEdge) => {
    if (edge.source !== edge.target) flowEdges.push(edge);
  };

  /** Variable id for a read: a name, "#prop:obj.key", or "#ret:fn" / "#ret:obj.method". */
  const resolveSource = (file: IndexedFile, fn: ScanFn, name: string): string | undefined => {
    if (name.startsWith("#prop:")) return propVars.get(name.slice(6));
    if (name.startsWith("#ret:")) {
      const ref = name.slice(5);
      const dot = ref.lastIndexOf(".");
      const target = dot > 0 ? resolveFn(file.filePath, fn, ref.slice(dot + 1), ref.slice(0, dot)) : resolveFn(file.filePath, fn, ref);
      const callee = target ? fnById.get(target.id) : undefined;
      return callee ? gid(callee.filePath, callee.returnVar.id) : undefined;
    }
    if (name.startsWith("#lit:")) return undefined;
    return lookupVar(file, fn, name);
  };

  let literalSeq = 0;
  const literalVar = (file: IndexedFile, fn: ScanFn, text: string, line: number): string => {
    literalSeq += 1;
    return addVar(file.filePath, { id: `literal:${text}:${line}:${literalSeq}`, name: text, kind: "literal", line, functionId: fn.id, ownerClass: fn.ownerClass });
  };

  /** Condition values decide the target: control edges from each to it. */
  const controlInto = (file: IndexedFile, fn: ScanFn, controls: string[] | undefined, targetId: string, line: number) => {
    const fromId = gid(file.filePath, fn.id);
    for (const name of controls ?? []) {
      const src = resolveSource(file, fn, name);
      if (src) pushFlow({ source: src, target: targetId, kind: "control", functionId: fromId, line });
    }
  };

  const connectCall = (file: IndexedFile, fn: ScanFn, call: ScanCall, intoId?: string) => {
    const target = resolveFn(file.filePath, fn, call.name, call.recv);
    if (!target) return;
    const callee = fnById.get(target.id);
    if (!callee) return;
    const fromId = gid(file.filePath, fn.id);
    if (!edges.some((e) => e.source === fromId && e.target === target.id && e.type === "calls")) {
      edges.push({ source: fromId, target: target.id, type: "calls", direction: "forward", weight: 1 });
    }
    call.argNames.forEach((arg, index) => {
      const param = callee.params[index];
      if (!param) return;
      const paramId = gid(callee.filePath, param.id);
      for (const name of arg) {
        const src = name.startsWith("#lit:") ? literalVar(file, fn, name.slice(5), call.line) : resolveSource(file, fn, name);
        if (!src) continue;
        pushFlow({ source: src, target: paramId, kind: "arg", functionId: fromId, line: call.line, heuristic: target.resolution === "project" });
      }
      if (call.controls?.length) controlInto(file, fn, call.controls, paramId, call.line);
    });
    if (intoId) {
      const retId = gid(callee.filePath, callee.returnVar.id);
      pushFlow({ source: retId, target: intoId, kind: "call_result", functionId: fromId, line: call.line, heuristic: target.resolution === "project" });
    }
  };

  for (const file of indexed) {
    for (const fn of file.scan.functions) {
      const id = gid(file.filePath, fn.id);
      for (const call of fn.calls) connectCall(file, fn, call);
      for (const assign of fn.assigns) {
        const targetId = file.varByLocal.get(assign.targetId);
        if (!targetId) continue;
        for (const name of assign.reads) {
          const src = resolveSource(file, fn, name);
          if (src && src !== targetId) pushFlow({ source: src, target: targetId, kind: "assign", functionId: id, line: assign.line });
        }
        if (assign.call) connectCall(file, fn, assign.call, targetId);
        controlInto(file, fn, assign.controls, targetId, assign.line);
      }
      for (const ret of fn.returns) {
        const retId = file.varByLocal.get(fn.returnVar.id);
        if (!retId) continue;
        for (const name of ret.reads) {
          const src = resolveSource(file, fn, name);
          if (src) pushFlow({ source: src, target: retId, kind: "return", functionId: id, line: ret.line });
        }
        if (ret.call) connectCall(file, fn, ret.call, retId);
        if (ret.reads.length || ret.call) controlInto(file, fn, ret.controls, retId, ret.line);
      }
      for (const write of fn.fieldWrites) {
        const fieldId = lookupVar(file, fn, write.field);
        if (!fieldId) continue;
        for (const name of write.reads) {
          const src = resolveSource(file, fn, name);
          if (src) pushFlow({ source: src, target: fieldId, kind: "write", functionId: id, line: write.line });
        }
        controlInto(file, fn, write.controls, fieldId, write.line);
        edges.push({ source: id, target: fieldId, type: "writes_to", direction: "forward", weight: 1 });
      }
      for (const write of fn.propWrites ?? []) {
        const propId = propVars.get(write.prop);
        if (!propId) continue;
        for (const name of write.reads) {
          const src = resolveSource(file, fn, name);
          if (src) pushFlow({ source: src, target: propId, kind: "write", functionId: id, line: write.line });
        }
        if (write.call) connectCall(file, fn, write.call, propId);
        controlInto(file, fn, write.controls, propId, write.line);
        if (!edges.some((e) => e.source === id && e.target === propId && e.type === "writes_to")) {
          edges.push({ source: id, target: propId, type: "writes_to", direction: "forward", weight: 1 });
        }
      }
      const reads = new Set<string>();
      const writes = new Set<string>();
      const flows: ScanFlow[] = [...fn.assigns, ...fn.returns, ...fn.fieldWrites, ...(fn.propWrites ?? [])];
      const controlNames = [...flows.flatMap((f) => f.controls ?? []), ...fn.calls.flatMap((c) => c.controls ?? [])];
      for (const flow of [...flows, { line: 0, reads: [...controlNames, ...fn.calls.flatMap((c) => c.argNames.flat())] }]) {
        for (const name of flow.reads) {
          const src = resolveSource(file, fn, name);
          const variable = src ? vars.get(src) : undefined;
          if (variable && (variable.kind === "field" || variable.kind === "global")) reads.add(variable.id);
        }
      }
      for (const write of fn.fieldWrites) {
        const fieldId = lookupVar(file, fn, write.field);
        if (fieldId) writes.add(fieldId);
      }
      for (const write of fn.propWrites ?? []) {
        const propId = propVars.get(write.prop);
        if (propId) writes.add(propId);
      }
      functions.push({
        id,
        name: fn.name,
        ...(fn.ownerClass ? { owner: fn.ownerClass } : {}),
        filePath: file.filePath,
        lineRange: [fn.line, fn.endLine],
        language: languageOf(file.filePath),
        signature: `${fn.ownerClass ? `${fn.ownerClass}.` : ""}${fn.name}(${fn.params.map((p) => p.name).join(", ")})`,
        params: fn.params.map((p) => ({ name: p.name, varId: gid(file.filePath, p.id) })),
        returnVarId: gid(file.filePath, fn.returnVar.id),
        reads: [...reads],
        writes: [...writes],
        locals: fn.locals.map((v) => gid(file.filePath, v.id)),
        calls: dedupeCalls(fn.calls).map((call) => {
          const target = resolveFn(file.filePath, fn, call.name, call.recv);
          return {
            callee: call.recv && call.recv !== "this" ? `${call.recv}.${call.name}` : call.name,
            ...(target ? { targetId: target.id, resolution: target.resolution } : {}),
            line: call.line,
            ...(call.args?.length ? { args: call.args } : {}),
          };
        }),
      });
    }
  }

  for (const file of indexed) {
    const moduleFn: ScanFn = {
      id: "(module)", name: "(module)", line: 0, endLine: 0, params: [], locals: [],
      returnVar: { id: "(module-return)", name: "(return)", kind: "return", line: 0 },
      calls: [], assigns: [], returns: [], fieldWrites: [],
    };
    for (const write of file.scan.globalPropWrites ?? []) {
      const propId = propVars.get(write.prop);
      if (!propId) continue;
      for (const name of write.reads) {
        const src = resolveSource(file, moduleFn, name);
        if (src) pushFlow({ source: src, target: propId, kind: "write", line: write.line });
      }
    }
  }

  const seenEdge = new Set<string>();
  const uniqueFlows = flowEdges.filter((e) => {
    const key = `${e.source}|${e.target}|${e.kind}|${e.line ?? ""}`;
    if (seenEdge.has(key)) return false;
    seenEdge.add(key);
    return vars.has(e.source) && vars.has(e.target);
  });

  const dataFlow: DataFlowGraph = {
    version: "1.0.0",
    kind: "dataflow",
    generatedAt: new Date().toISOString(),
    extractor: "sync-rate-symbols",
    languages: [...new Set(files.map((f) => languageOf(f.filePath)).filter((l) => l !== "text"))],
    stats: {
      files: files.length,
      skippedFiles: 0,
      functions: functions.length,
      variables: variables.length,
      edges: uniqueFlows.length,
      calls: functions.reduce((n, fn) => n + fn.calls.length, 0),
      resolvedCalls: functions.reduce((n, fn) => n + fn.calls.filter((c) => c.targetId).length, 0),
    },
    functions,
    variables,
    edges: uniqueFlows,
    warnings: [],
  };

  return { nodes, edges, dataFlow };
}
