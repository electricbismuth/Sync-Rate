/**
 * Experimental Tree-sitter front-end for the initial Code Map scan.
 * Emits the same FileScan shape as the legacy scanner so buildSymbolGraph stays shared.
 * Keep symbols.ts untouched; flip SYNC_RATE_SCANNER=tree-sitter (or options.scanner) to try this path.
 */
import Parser, { type Language, type SyntaxNode } from "tree-sitter";
import JavaScript from "tree-sitter-javascript";
import TypeScript from "tree-sitter-typescript";
import Python from "tree-sitter-python";
import Go from "tree-sitter-go";
import Rust from "tree-sitter-rust";
import Java from "tree-sitter-java";
import Ruby from "tree-sitter-ruby";
import CSharp from "tree-sitter-c-sharp";
import type { FileScan, ScanCall, ScanClass, ScanFn, ScanVar } from "./symbols.js";

type LangId = "javascript" | "typescript" | "tsx" | "python" | "go" | "rust" | "java" | "ruby" | "csharp";

const SKIP_NAMES = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "return",
  "new", "typeof", "instanceof", "void", "delete", "await", "async", "function", "class",
  "const", "let", "var", "using", "interface", "type", "enum", "export", "import", "from",
  "as", "of", "in", "extends", "implements", "public", "private", "protected", "readonly",
  "static", "get", "set", "constructor", "super", "this", "self", "cls", "true", "false",
  "null", "undefined", "None", "True", "False", "fn", "func", "def", "mod", "use", "crate",
  "pub", "mut", "impl", "trait", "struct", "package", "namespace", "void", "int", "string",
]);

const parsers = new Map<LangId, Parser>();

function emptyScan(): FileScan {
  return { classes: [], functions: [], globals: [], propMethods: [], globalPropWrites: [] };
}

function languageIdFor(filePath: string): LangId | null {
  if (/\.tsx$/i.test(filePath)) return "tsx";
  if (/\.ts$/i.test(filePath)) return "typescript";
  if (/\.(jsx?|mjs|cjs)$/i.test(filePath)) return "javascript";
  if (/\.py$/i.test(filePath)) return "python";
  if (/\.go$/i.test(filePath)) return "go";
  if (/\.rs$/i.test(filePath)) return "rust";
  if (/\.java$/i.test(filePath)) return "java";
  if (/\.rb$/i.test(filePath)) return "ruby";
  if (/\.cs$/i.test(filePath)) return "csharp";
  return null;
}

function grammarFor(id: LangId): Language {
  switch (id) {
    case "javascript":
      return JavaScript as unknown as Language;
    case "typescript":
      return TypeScript.typescript as unknown as Language;
    case "tsx":
      return TypeScript.tsx as unknown as Language;
    case "python":
      return Python as unknown as Language;
    case "go":
      return Go as unknown as Language;
    case "rust":
      return Rust as unknown as Language;
    case "java":
      return Java as unknown as Language;
    case "ruby":
      return Ruby as unknown as Language;
    case "csharp":
      return CSharp as unknown as Language;
  }
}

function parserFor(id: LangId): Parser {
  let parser = parsers.get(id);
  if (!parser) {
    parser = new Parser();
    parser.setLanguage(grammarFor(id));
    parsers.set(id, parser);
  }
  return parser;
}

function lineOf(node: SyntaxNode): number {
  return node.startPosition.row + 1;
}

function endLineOf(node: SyntaxNode): number {
  return node.endPosition.row + 1;
}

function field(node: SyntaxNode, name: string): SyntaxNode | null {
  return node.childForFieldName(name);
}

function fieldText(node: SyntaxNode, name: string): string | null {
  return field(node, name)?.text ?? null;
}

function namedChildren(node: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let i = 0; i < node.namedChildCount; i += 1) {
    const child = node.namedChild(i);
    if (child) out.push(child);
  }
  return out;
}

function descendantsOfType(node: SyntaxNode, type: string, out: SyntaxNode[] = []): SyntaxNode[] {
  if (node.type === type) out.push(node);
  for (const child of namedChildren(node)) descendantsOfType(child, type, out);
  return out;
}

function firstIdentifier(node: SyntaxNode | null | undefined): string | null {
  if (!node) return null;
  if (node.type === "identifier" || node.type === "property_identifier" || node.type === "type_identifier"
    || node.type === "field_identifier" || node.type === "constant" || node.type === "name") {
    return node.text;
  }
  for (const child of namedChildren(node)) {
    const hit = firstIdentifier(child);
    if (hit) return hit;
  }
  return null;
}

function identsIn(node: SyntaxNode | null | undefined, out: string[] = []): string[] {
  if (!node) return out;
  if (
    (node.type === "identifier" || node.type === "property_identifier" || node.type === "field_identifier")
    && !SKIP_NAMES.has(node.text)
  ) {
    out.push(node.text);
  }
  for (const child of namedChildren(node)) identsIn(child, out);
  return out;
}

function unique(names: string[]): string[] {
  return [...new Set(names.filter((n) => n && !SKIP_NAMES.has(n)))];
}

function makeReturnVar(fnId: string, line: number, owner?: string): ScanVar {
  return { id: `return:${fnId}`, name: "(return)", kind: "return", line, functionId: fnId, ownerClass: owner };
}

function makeFn(
  scan: FileScan,
  seq: { n: number },
  name: string,
  node: SyntaxNode,
  params: string[],
  owner?: string,
  parentId?: string,
): ScanFn {
  seq.n += 1;
  const id = `fn:${owner ? `${owner}.` : ""}${name}:${lineOf(node)}:${seq.n}`;
  const fn: ScanFn = {
    id,
    name,
    line: lineOf(node),
    endLine: endLineOf(node),
    ownerClass: owner,
    parentId,
    params: params.map((pname, i) => ({
      id: `param:${pname}:${lineOf(node)}:${i}`,
      name: pname,
      kind: "param",
      line: lineOf(node),
      functionId: id,
      ownerClass: owner,
    })),
    locals: [],
    returnVar: makeReturnVar(id, lineOf(node), owner),
    calls: [],
    assigns: [],
    returns: [],
    fieldWrites: [],
    propWrites: [],
  };
  scan.functions.push(fn);
  return fn;
}

function addLocal(fn: ScanFn, name: string, line: number, seq: { n: number }, reads: string[], call?: ScanCall): void {
  seq.n += 1;
  const local: ScanVar = {
    id: `local:${name}:${line}:${seq.n}`,
    name,
    kind: "local",
    line,
    functionId: fn.id,
    ownerClass: fn.ownerClass,
  };
  fn.locals.push(local);
  fn.assigns.push({ line, targetId: local.id, reads, call });
  if (call) fn.calls.push(call);
}

function addGlobal(scan: FileScan, name: string, line: number): void {
  if (scan.globals.some((g) => g.name === name)) return;
  scan.globals.push({ id: `global:${name}:${line}`, name, kind: "global", line });
}

function recordCall(fn: ScanFn, name: string, line: number, argsNode: SyntaxNode | null, recv?: string): void {
  const argNames = argsNode ? [unique(identsIn(argsNode))] : [[]];
  fn.calls.push({ name, line, argNames, recv });
}

function paramsFromList(list: SyntaxNode | null, lang: LangId): string[] {
  if (!list) return [];
  const names: string[] = [];
  for (const child of namedChildren(list)) {
    if (child.type === "identifier" || child.type === "name") {
      if (!SKIP_NAMES.has(child.text)) names.push(child.text);
      continue;
    }
    if (
      child.type === "required_parameter"
      || child.type === "optional_parameter"
      || child.type === "parameter_declaration"
      || child.type === "parameter"
      || child.type === "simple_parameter"
      || child.type === "typed_parameter"
      || child.type === "default_parameter"
      || child.type === "formal_parameter"
    ) {
      const pattern = field(child, "pattern") ?? field(child, "name") ?? child.namedChild(0);
      const id = firstIdentifier(pattern);
      if (id && !SKIP_NAMES.has(id)) names.push(id);
      continue;
    }
    if (child.type === "rest_parameter" || child.type === "spread_parameter") {
      const id = firstIdentifier(child);
      if (id && !SKIP_NAMES.has(id)) names.push(id);
    }
  }
  if (lang === "python") return names.filter((n) => n !== "self" && n !== "cls");
  if (lang === "rust") return names.filter((n) => n !== "self");
  return names;
}

function goReceiverType(recv: SyntaxNode | null): string | undefined {
  if (!recv) return undefined;
  const pointer = descendantsOfType(recv, "type_identifier");
  return pointer[0]?.text;
}

function walkBody(lang: LangId, body: SyntaxNode | null, fn: ScanFn, scan: FileScan, seq: { n: number }, classCtx?: ScanClass): void {
  if (!body) return;
  // Capture assigns/calls/returns inside this function; nested fn/class nodes are skipped here
  // and handled by the outer walk so they get their own ScanFn.
  walkDeep(lang, body, fn, scan, seq, classCtx);
}

function walkDeep(lang: LangId, node: SyntaxNode, fn: ScanFn, scan: FileScan, seq: { n: number }, classCtx?: ScanClass): void {
  const stack: SyntaxNode[] = [...namedChildren(node)];
  while (stack.length) {
    const cur = stack.pop()!;
    // Skip nested function scopes — they get their own ScanFn.
    if (isFnNode(lang, cur) || isClassNode(lang, cur)) continue;
    captureStatement(lang, cur, fn, scan, seq, classCtx);
    for (const child of namedChildren(cur)) stack.push(child);
  }
}

function isClassNode(lang: LangId, node: SyntaxNode): boolean {
  switch (lang) {
    case "javascript":
    case "typescript":
    case "tsx":
      return node.type === "class_declaration" || node.type === "abstract_class_declaration"
        || node.type === "interface_declaration" || node.type === "enum_declaration";
    case "python":
      return node.type === "class_definition";
    case "go":
      return node.type === "type_declaration";
    case "rust":
      return node.type === "struct_item" || node.type === "enum_item" || node.type === "trait_item" || node.type === "impl_item";
    case "java":
      return node.type === "class_declaration" || node.type === "interface_declaration" || node.type === "enum_declaration" || node.type === "record_declaration";
    case "csharp":
      return node.type === "class_declaration" || node.type === "interface_declaration" || node.type === "struct_declaration" || node.type === "enum_declaration" || node.type === "record_declaration";
    case "ruby":
      return node.type === "class" || node.type === "module";
  }
}

function isFnNode(lang: LangId, node: SyntaxNode): boolean {
  switch (lang) {
    case "javascript":
    case "typescript":
    case "tsx":
      return node.type === "function_declaration" || node.type === "generator_function_declaration"
        || node.type === "method_definition" || node.type === "function_expression" || node.type === "arrow_function";
    case "python":
      return node.type === "function_definition";
    case "go":
      return node.type === "function_declaration" || node.type === "method_declaration";
    case "rust":
      return node.type === "function_item";
    case "java":
      return node.type === "method_declaration" || node.type === "constructor_declaration";
    case "csharp":
      return node.type === "method_declaration" || node.type === "constructor_declaration" || node.type === "local_function_statement";
    case "ruby":
      return node.type === "method" || node.type === "singleton_method";
  }
}

function captureStatement(lang: LangId, node: SyntaxNode, fn: ScanFn, scan: FileScan, seq: { n: number }, classCtx?: ScanClass): void {
  switch (lang) {
    case "javascript":
    case "typescript":
    case "tsx":
      visitJs(node, fn, scan, seq, classCtx, true);
      break;
    case "python":
      visitPy(node, fn, scan, seq, classCtx, true);
      break;
    case "go":
      visitGo(node, fn, seq, true);
      break;
    case "rust":
      visitRust(node, fn, seq, true);
      break;
    case "java":
      visitJava(node, fn, seq, true);
      break;
    case "csharp":
      visitCSharp(node, fn, seq, true);
      break;
    case "ruby":
      visitRuby(node, fn, scan, seq, true);
      break;
  }
}

function visitJs(node: SyntaxNode, fn: ScanFn, _scan: FileScan, seq: { n: number }, classCtx?: ScanClass, leafOnly = false): void {
  if (node.type === "lexical_declaration" || node.type === "variable_declaration") {
    for (const decl of namedChildren(node).filter((c) => c.type === "variable_declarator")) {
      const name = firstIdentifier(field(decl, "name"));
      const value = field(decl, "value");
      if (!name) continue;
      const callNode = value?.type === "call_expression" ? value : null;
      const call = callNode
        ? {
            name: firstIdentifier(field(callNode, "function")) ?? firstIdentifier(callNode) ?? "call",
            line: lineOf(callNode),
            argNames: [unique(identsIn(field(callNode, "arguments")))],
            recv: undefined as string | undefined,
          }
        : undefined;
      if (callNode) {
        const fnNode = field(callNode, "function");
        if (fnNode?.type === "member_expression") {
          call!.recv = firstIdentifier(field(fnNode, "object")) ?? undefined;
          call!.name = firstIdentifier(field(fnNode, "property")) ?? call!.name;
        }
      }
      addLocal(fn, name, lineOf(decl), seq, unique(identsIn(value)), call);
    }
    return;
  }
  if (node.type === "assignment_expression") {
    const left = field(node, "left");
    const right = field(node, "right");
    if (left?.type === "member_expression") {
      const obj = firstIdentifier(field(left, "object"));
      const prop = firstIdentifier(field(left, "property"));
      if (obj === "this" && prop && classCtx && !classCtx.fields.some((f) => f.name === prop)) {
        classCtx.fields.push({ id: `field:${prop}:${lineOf(node)}`, name: prop, kind: "field", line: lineOf(node), ownerClass: classCtx.name });
      }
      if (obj === "this" && prop) {
        fn.fieldWrites.push({ line: lineOf(node), field: prop, reads: unique(identsIn(right)) });
      } else if (obj && prop) {
        fn.propWrites = fn.propWrites ?? [];
        fn.propWrites.push({ line: lineOf(node), prop: `${obj}.${prop}`, reads: unique(identsIn(right)) });
      }
    }
    return;
  }
  if (node.type === "return_statement") {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "call_expression" && leafOnly) {
    const fnNode = field(node, "function");
    let name = firstIdentifier(fnNode);
    let recv: string | undefined;
    if (fnNode?.type === "member_expression") {
      recv = firstIdentifier(field(fnNode, "object")) ?? undefined;
      name = firstIdentifier(field(fnNode, "property"));
    }
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), recv);
  }
}

function visitPy(node: SyntaxNode, fn: ScanFn, _scan: FileScan, seq: { n: number }, classCtx?: ScanClass, leafOnly = false): void {
  if (node.type === "expression_statement") {
    const inner = node.namedChild(0);
    if (inner) visitPy(inner, fn, _scan, seq, classCtx, leafOnly);
    return;
  }
  if (node.type === "assignment") {
    const left = field(node, "left") ?? node.namedChild(0);
    const right = field(node, "right") ?? node.namedChild(1);
    if (left?.type === "attribute") {
      const obj = firstIdentifier(left.namedChild(0));
      const prop = firstIdentifier(left.namedChild(1));
      if (obj === "self" && prop) {
        if (classCtx && !classCtx.fields.some((f) => f.name === prop)) {
          classCtx.fields.push({ id: `field:${prop}:${lineOf(node)}`, name: prop, kind: "field", line: lineOf(node), ownerClass: classCtx.name });
        }
        fn.fieldWrites.push({ line: lineOf(node), field: prop, reads: unique(identsIn(right)) });
      }
      return;
    }
    const name = firstIdentifier(left);
    if (!name) return;
    const callNode = right?.type === "call" ? right : null;
    const call = callNode
      ? { name: firstIdentifier(field(callNode, "function")) ?? "call", line: lineOf(callNode), argNames: [unique(identsIn(field(callNode, "arguments")))] }
      : undefined;
    addLocal(fn, name, lineOf(node), seq, unique(identsIn(right)), call);
    return;
  }
  if (node.type === "return_statement") {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "call" && leafOnly) {
    const callee = field(node, "function");
    let name = firstIdentifier(callee);
    let recv: string | undefined;
    if (callee?.type === "attribute") {
      recv = firstIdentifier(callee.namedChild(0)) ?? undefined;
      name = firstIdentifier(callee.namedChild(1));
    }
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), recv);
  }
}

function visitGo(node: SyntaxNode, fn: ScanFn, seq: { n: number }, leafOnly = false): void {
  if (node.type === "short_var_declaration") {
    const left = field(node, "left");
    const right = field(node, "right");
    const leftIds = left ? namedChildren(left).filter((n) => n.type === "identifier") : [];
    for (const n of leftIds) {
      if (!SKIP_NAMES.has(n.text)) addLocal(fn, n.text, lineOf(node), seq, unique(identsIn(right)));
    }
    return;
  }
  if (node.type === "var_declaration") {
    for (const spec of namedChildren(node)) {
      const name = firstIdentifier(field(spec, "name") ?? spec);
      if (name) addLocal(fn, name, lineOf(node), seq, unique(identsIn(field(spec, "value"))));
    }
    return;
  }
  if (node.type === "return_statement") {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "call_expression" && leafOnly) {
    const fnNode = field(node, "function");
    let name = firstIdentifier(fnNode);
    let recv: string | undefined;
    if (fnNode?.type === "selector_expression") {
      recv = firstIdentifier(field(fnNode, "operand")) ?? undefined;
      name = firstIdentifier(field(fnNode, "field"));
    }
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), recv);
  }
}

function visitRust(node: SyntaxNode, fn: ScanFn, seq: { n: number }, leafOnly = false): void {
  if (node.type === "let_declaration") {
    const name = firstIdentifier(field(node, "pattern"));
    const value = field(node, "value");
    if (name) addLocal(fn, name, lineOf(node), seq, unique(identsIn(value)));
    return;
  }
  if (node.type === "return_expression" || (node.type === "return_statement")) {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "call_expression" && leafOnly) {
    const fnNode = field(node, "function");
    let name = firstIdentifier(fnNode);
    let recv: string | undefined;
    if (fnNode?.type === "field_expression") {
      recv = firstIdentifier(field(fnNode, "value")) ?? undefined;
      name = firstIdentifier(field(fnNode, "field"));
    }
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), recv);
  }
}

function visitJava(node: SyntaxNode, fn: ScanFn, seq: { n: number }, leafOnly = false): void {
  if (node.type === "local_variable_declaration") {
    for (const decl of descendantsOfType(node, "variable_declarator")) {
      const name = firstIdentifier(field(decl, "name") ?? decl);
      const value = field(decl, "value");
      if (name) addLocal(fn, name, lineOf(decl), seq, unique(identsIn(value)));
    }
    return;
  }
  if (node.type === "return_statement") {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "method_invocation" && leafOnly) {
    const name = fieldText(node, "name") ?? firstIdentifier(field(node, "name"));
    const obj = field(node, "object");
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), firstIdentifier(obj) ?? undefined);
  }
}

function visitCSharp(node: SyntaxNode, fn: ScanFn, seq: { n: number }, leafOnly = false): void {
  if (node.type === "local_declaration_statement" || node.type === "variable_declaration") {
    for (const decl of descendantsOfType(node, "variable_declarator")) {
      const name = firstIdentifier(field(decl, "name") ?? decl);
      const value = field(decl, "value");
      if (name) addLocal(fn, name, lineOf(decl), seq, unique(identsIn(value)));
    }
    return;
  }
  if (node.type === "return_statement") {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "invocation_expression" && leafOnly) {
    const fnNode = field(node, "function");
    let name = firstIdentifier(fnNode);
    let recv: string | undefined;
    if (fnNode?.type === "member_access_expression") {
      recv = firstIdentifier(field(fnNode, "expression")) ?? undefined;
      name = firstIdentifier(field(fnNode, "name"));
    }
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), recv);
  }
}

function visitRuby(node: SyntaxNode, fn: ScanFn, _scan: FileScan, seq: { n: number }, leafOnly = false): void {
  if (node.type === "assignment") {
    const left = field(node, "left") ?? node.namedChild(0);
    const right = field(node, "right") ?? node.namedChild(1);
    const name = firstIdentifier(left);
    if (name) addLocal(fn, name, lineOf(node), seq, unique(identsIn(right)));
    return;
  }
  if (node.type === "return") {
    fn.returns.push({ line: lineOf(node), reads: unique(identsIn(node)) });
    return;
  }
  if (node.type === "call" && leafOnly) {
    const method = field(node, "method") ?? field(node, "name");
    const recv = field(node, "receiver");
    const name = firstIdentifier(method);
    if (name) recordCall(fn, name, lineOf(node), field(node, "arguments"), firstIdentifier(recv) ?? undefined);
  }
}

interface WalkCtx {
  lang: LangId;
  scan: FileScan;
  seq: { n: number };
  classStack: ScanClass[];
  fnStack: ScanFn[];
  implOwner?: string;
}

function currentClass(ctx: WalkCtx): ScanClass | undefined {
  return ctx.classStack[ctx.classStack.length - 1];
}

function currentFn(ctx: WalkCtx): ScanFn | undefined {
  return ctx.fnStack[ctx.fnStack.length - 1];
}

function walk(node: SyntaxNode, ctx: WalkCtx): void {
  const { lang, scan, seq } = ctx;

  if (isClassNode(lang, node) && lang !== "go" && lang !== "rust") {
    const tag: ScanClass["tag"] =
      node.type.includes("interface") ? "interface"
        : node.type.includes("enum") ? "enum"
          : "class";
    let name = fieldText(node, "name") ?? firstIdentifier(field(node, "name"));
    if (lang === "ruby") name = firstIdentifier(node.namedChild(0)) ?? name;
    if (name) {
      const cls: ScanClass = { name, line: lineOf(node), endLine: endLineOf(node), tag, fields: [] };
      scan.classes.push(cls);
      ctx.classStack.push(cls);
      for (const child of namedChildren(node)) walk(child, ctx);
      ctx.classStack.pop();
      return;
    }
  }

  if (lang === "go" && node.type === "type_declaration") {
    for (const spec of namedChildren(node)) {
      if (spec.type !== "type_spec") continue;
      const name = fieldText(spec, "name");
      const typ = field(spec, "type");
      if (!name || !typ) continue;
      if (typ.type === "struct_type" || typ.type === "interface_type") {
        const cls: ScanClass = {
          name,
          line: lineOf(spec),
          endLine: endLineOf(spec),
          tag: typ.type === "interface_type" ? "interface" : "class",
          fields: [],
        };
        if (typ.type === "struct_type") {
          for (const fieldDecl of descendantsOfType(typ, "field_declaration")) {
            const fname = fieldText(fieldDecl, "name") ?? firstIdentifier(field(fieldDecl, "name"));
            if (fname) cls.fields.push({ id: `field:${fname}:${lineOf(fieldDecl)}`, name: fname, kind: "field", line: lineOf(fieldDecl), ownerClass: name });
          }
        }
        scan.classes.push(cls);
      }
    }
    return;
  }

  if (lang === "rust" && (node.type === "struct_item" || node.type === "enum_item" || node.type === "trait_item")) {
    const name = fieldText(node, "name");
    if (name) {
      const cls: ScanClass = {
        name,
        line: lineOf(node),
        endLine: endLineOf(node),
        tag: node.type === "trait_item" ? "interface" : node.type === "enum_item" ? "enum" : "class",
        fields: [],
      };
      scan.classes.push(cls);
    }
    if (node.type === "struct_item") {
      for (const fieldDecl of descendantsOfType(node, "field_declaration")) {
        const fname = fieldText(fieldDecl, "name");
        const owner = fieldText(node, "name");
        if (fname && owner) {
          const cls = scan.classes.find((c) => c.name === owner);
          cls?.fields.push({ id: `field:${fname}:${lineOf(fieldDecl)}`, name: fname, kind: "field", line: lineOf(fieldDecl), ownerClass: owner });
        }
      }
    }
    return;
  }

  if (lang === "rust" && node.type === "impl_item") {
    const owner = fieldText(node, "type") ?? firstIdentifier(field(node, "type")) ?? undefined;
    const prev = ctx.implOwner;
    ctx.implOwner = owner;
    if (owner && !scan.classes.some((c) => c.name === owner)) {
      scan.classes.push({ name: owner, line: lineOf(node), endLine: endLineOf(node), tag: "class", fields: [] });
    }
    for (const child of namedChildren(node)) walk(child, ctx);
    ctx.implOwner = prev;
    return;
  }

  if (lang === "javascript" || lang === "typescript" || lang === "tsx") {
    if (node.type === "public_field_definition" || node.type === "field_definition") {
      const cls = currentClass(ctx);
      const name = fieldText(node, "name") ?? firstIdentifier(field(node, "property") ?? field(node, "name"));
      if (cls && name && !cls.fields.some((f) => f.name === name)) {
        cls.fields.push({ id: `field:${name}:${lineOf(node)}`, name, kind: "field", line: lineOf(node), ownerClass: cls.name });
      }
      return;
    }
  }

  if (isFnNode(lang, node)) {
    // Avoid double-counting nested arrow/function expressions that are values.
    if ((lang === "javascript" || lang === "typescript" || lang === "tsx")
      && (node.type === "arrow_function" || node.type === "function_expression")
      && node.parent
      && node.parent.type !== "program"
      && node.parent.type !== "export_statement"
      && node.parent.type !== "class_body") {
      // Still walk body for calls if inside a function — skip creating a top-level ScanFn for anonymous values.
      for (const child of namedChildren(node)) walk(child, ctx);
      return;
    }

    let name = fieldText(node, "name") ?? firstIdentifier(field(node, "name"));
    if (lang === "go" && node.type === "method_declaration") name = fieldText(node, "name") ?? name;
    if (!name && node.type === "constructor_declaration") name = "constructor";
    if (!name) {
      for (const child of namedChildren(node)) walk(child, ctx);
      return;
    }

    let owner = currentClass(ctx)?.name ?? ctx.implOwner;
    if (lang === "go" && node.type === "method_declaration") {
      owner = goReceiverType(field(node, "receiver")) ?? owner;
    }

    const paramsNode = field(node, "parameters") ?? field(node, "parameter") ?? namedChildren(node).find((c) => c.type.includes("parameter"));
    const params = paramsFromList(paramsNode ?? null, lang);
    const parent = currentFn(ctx);
    const fn = makeFn(scan, seq, name, node, params, owner, parent?.id);
    const body = field(node, "body") ?? namedChildren(node).find((c) => /body|block|statement_block|compound/.test(c.type)) ?? null;
    ctx.fnStack.push(fn);
    walkBody(lang, body, fn, scan, seq, currentClass(ctx));
    // Nested declarations inside the body (python nested def, etc.)
    if (body) {
      for (const child of namedChildren(body)) {
        if (isFnNode(lang, child) || isClassNode(lang, child)) walk(child, ctx);
      }
    }
    ctx.fnStack.pop();
    return;
  }

  // Module-level assignments / globals
  if (!currentFn(ctx) && !currentClass(ctx)) {
    if ((lang === "javascript" || lang === "typescript" || lang === "tsx")
      && (node.type === "lexical_declaration" || node.type === "variable_declaration")) {
      for (const decl of namedChildren(node).filter((c) => c.type === "variable_declarator")) {
        const name = firstIdentifier(field(decl, "name"));
        if (name) addGlobal(scan, name, lineOf(decl));
      }
    }
    if (lang === "python" && node.type === "expression_statement") {
      const assign = node.namedChild(0);
      if (assign?.type === "assignment") {
        const name = firstIdentifier(field(assign, "left"));
        if (name) addGlobal(scan, name, lineOf(assign));
      }
    }
  }

  for (const child of namedChildren(node)) walk(child, ctx);
}

/**
 * Parse one file with Tree-sitter. Returns null when the extension is unsupported.
 */
export function scanSourceTreeSitter(filePath: string, text: string): FileScan | null {
  if (!text || text.length > 1_500_000) return emptyScan();
  const lang = languageIdFor(filePath);
  if (!lang) return null;
  try {
    const tree = parserFor(lang).parse(text);
    const scan = emptyScan();
    const ctx: WalkCtx = { lang, scan, seq: { n: 0 }, classStack: [], fnStack: [] };
    walk(tree.rootNode, ctx);
    return scan;
  } catch {
    return null;
  }
}

export function treeSitterSupports(filePath: string): boolean {
  return languageIdFor(filePath) !== null;
}
