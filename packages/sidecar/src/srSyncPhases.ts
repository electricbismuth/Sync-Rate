/**
 * Agent phase definitions for Sync up. Each phase asks the agent for one JSON
 * file in `.sync-rate/agent-work/`; the sidecar validates and publishes it.
 */
import fs from "node:fs";
import path from "node:path";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { uiCanvasAgentGuide } from "@sync-rate/schema/uiKinds";
import type { GraphKind } from "@sync-rate/graph-store";

export type AgentPhaseId = "flows" | "feature-trace" | "architecture" | "ui" | "summaries" | "tour";
export type SyncPhaseId = "code-first" | AgentPhaseId;

export const AGENT_PHASE_ORDER: readonly AgentPhaseId[] = ["flows", "feature-trace", "architecture", "ui", "summaries", "tour"];

/** Phases a plain Sync up runs. The tour only runs when asked for (Regenerate Guided Tour). */
export const DEFAULT_AGENT_PHASES: readonly AgentPhaseId[] = AGENT_PHASE_ORDER.filter((p) => p !== "tour");

export interface AgentPhaseSpec {
  id: AgentPhaseId;
  label: string;
  workFile: string;
  /** Published graph file in `.sync-rate/`; summaries merge into the Code Map instead. */
  targetFile: string;
  kind: GraphKind;
}

export const AGENT_PHASES: Record<AgentPhaseId, AgentPhaseSpec> = {
  flows: { id: "flows", label: "Flows", workFile: "flows.json", targetFile: "flows-graph.json", kind: "domain" },
  "feature-trace": {
    id: "feature-trace",
    label: "Feature Trace",
    workFile: "feature-trace.json",
    targetFile: "feature-trace.json",
    kind: "feature-trace",
  },
  architecture: {
    id: "architecture",
    label: "Architecture",
    workFile: "architecture.json",
    targetFile: "architecture.json",
    kind: "architecture",
  },
  ui: { id: "ui", label: "UI pages", workFile: "ui-canvas.json", targetFile: "ui-canvas.json", kind: "ui" },
  summaries: { id: "summaries", label: "Summaries", workFile: "summaries.json", targetFile: "code-map.json", kind: "knowledge" },
  tour: { id: "tour", label: "Guided tour", workFile: "tour.json", targetFile: "tour.json", kind: "knowledge" },
};

export function isAgentPhaseId(value: unknown): value is AgentPhaseId {
  return typeof value === "string" && (AGENT_PHASE_ORDER as readonly string[]).includes(value);
}

/**
 * Compact text view of the Code Map so the agent starts from facts already
 * gathered for free instead of re-reading the whole tree.
 */
export function writeCodeDigest(workDir: string, graph: KnowledgeGraph): string {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const inbound = new Map<string, number>();
  const called = new Map<string, number>();
  const members = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.type === "imports") inbound.set(e.target, (inbound.get(e.target) ?? 0) + 1);
    if (e.type === "calls") called.set(e.target, (called.get(e.target) ?? 0) + 1);
    if (e.type === "contains" && byId.get(e.source)?.type === "file") {
      const kind = byId.get(e.target)?.type;
      if (kind === "class" || kind === "function") members.set(e.source, [...(members.get(e.source) ?? []), e.target]);
    }
  }
  const count = (type: string) => graph.nodes.filter((n) => n.type === type).length;
  const lines: string[] = [
    `# Code digest for ${graph.project.name}`,
    `Languages: ${graph.project.languages.join(", ") || "unknown"}`,
    `Files: ${count("file")}, classes: ${count("class")}, functions: ${count("function")}, variables: ${count("variable")}, edges: ${graph.edges.length}`,
    "",
    "File ids use the form file:<relative path>. Reuse these ids exactly.",
    "Under each file, the top classes and functions are listed by name (most called first).",
    "",
  ];
  for (const layer of graph.layers) {
    const files = layer.nodeIds.filter((id) => byId.get(id)?.type === "file");
    if (!files.length) continue;
    lines.push(`## ${layer.name} (${files.length} files)`);
    const ranked = [...files].sort((a, b) => (inbound.get(b) ?? 0) - (inbound.get(a) ?? 0));
    for (const id of ranked.slice(0, 200)) {
      const n = inbound.get(id) ?? 0;
      lines.push(`- ${id}${n ? `  (imported by ${n})` : ""}`);
      const syms = (members.get(id) ?? []).sort((a, b) => (called.get(b) ?? 0) - (called.get(a) ?? 0)).slice(0, 8);
      if (syms.length) lines.push(`  symbols: ${syms.map((s) => byId.get(s)?.name ?? s).join(", ")}`);
    }
    if (ranked.length > 200) lines.push(`- ... ${ranked.length - 200} more`);
    lines.push("");
  }
  const file = path.join(workDir, "code-digest.md");
  fs.writeFileSync(file, `${lines.join("\n")}\n`, "utf8");
  return file;
}

const SHARED_RULES = (out: string) => `
Rules:
- You are running non-interactively inside Sync Rate. Do not ask questions or wait for confirmation. Make reasonable choices and finish.
- Do not modify any project source files. The only file you may write is: ${out}
- Write strict JSON only (no comments, no markdown fences) to that file, then reply with one short sentence.
- Every node needs: id, type, name, summary, tags (array), complexity ("simple" | "moderate" | "complex").
- Every edge needs: source, target, type, direction ("forward"), weight (0..1). Both ends must be node ids present in your file.
- When you point at a source file, include a node with type "file", the exact id from the digest (file:<path>), and filePath.`;

/**
 * Shared brief: the opened folder may be one app or an ecosystem of programs that
 * integrate without sharing source imports (APIs, queues, files, sockets, …).
 */
const ECOSYSTEM_BRIEF = `Ecosystem check (do this before you specialize):
- Look at top-level folders, package manifests (package.json, go.mod, Cargo.toml, pyproject.toml, *.csproj, Gemfile, …), Docker/compose files, READMEs, and config for URLs, ports, topics, queues, and service names.
- Decide whether this folder is (a) one program, or (b) several independent software components that work together as an ecosystem (for example frontend + backend + microservices, or multiple apps that share data).
- Components may have little or no source-level dependency (few or no imports across folders) and still integrate through HTTP/gRPC/GraphQL APIs, message buses, databases, files, sockets, env URLs, or other data communications.
- Do not force everything into one app story when the tree is clearly multi-component. Name each component, say how it talks to the others, and keep cross-component links as communication — not as fake code imports.
- If it is clearly one app, say so briefly and continue. If unsure, prefer the multi-component reading when separate entry points, manifests, or deploy units exist.`;

const GRAPH_ENVELOPE = `Top-level shape: {"version":"1.0.0","project":{"name":"...","languages":[],"frameworks":[],"description":"...","analyzedAt":"<ISO date>","gitCommitHash":""},"nodes":[],"edges":[],"layers":[],"tour":[]}`;

export function buildPhasePrompt(phase: AgentPhaseId, ctx: { digestPath: string; codeMapPath: string; outPath: string; flowsPath?: string }): string {
  const head = `Read ${ctx.digestPath} first (a cheap summary of the static Code Map). Open ${ctx.codeMapPath} or source files only when you need detail.

${ECOSYSTEM_BRIEF}`;
  switch (phase) {
    case "flows":
      return `${head}

Task: build the Flows map for this project.
- Group behavior into business domains (type "domain"), each with user-visible flows (type "flow"), each with ordered steps (type "step").
- Edges: domain -> flow uses "contains_flow"; flow -> step and step -> next step use "flow_step"; links between domains use "cross_domain".
- On flow nodes set domainMeta.entryPoint (a file id or route) and domainMeta.entryType ("http" | "cli" | "event" | "cron" | "manual").
- Link steps to the file nodes that implement them with "depends_on".
- If this is a multi-component ecosystem: give each major component (or its product area) its own domain when that helps; use "cross_domain" for journeys that cross programs via API/events/data; set entryType to match how that component is reached (often "http" or "event"); never invent a code "depends_on" across components when the real link is a network or data call — put the client and server steps in their own files and connect the flows with "cross_domain" or sequential steps that name the communication.
- Aim for 3-8 domains and the flows that matter most. Prefer accuracy over coverage.
${GRAPH_ENVELOPE}
${SHARED_RULES(ctx.outPath)}`;
    case "feature-trace":
      return `${head}${ctx.flowsPath ? `\nFlows already mapped are in ${ctx.flowsPath}; stay consistent with them.` : ""}

Task: write a Feature Trace for a person using this project.
- One feature per thing a person can do (open a project, browse a map, ask the agent). Aim for the real ones, not every function.
- Each feature has touchpoints: the screen, button, config, or command the person touches. kind is "ui", "config", "cli", "input", "api", "data", "hw", "cloud", "schedule", or "notification".
- Optional but useful: touchpoint "direction" ("input" when the person or world drives it, "output" when the app drives it, "both"), and "confidence" ("high", "medium", "low") on touchpoints and steps.
- When a chain breaks (the code that connects two steps was not found), add a step with "gap":true and a short "gapReason" instead of guessing.
- Each touchpoint traces to code steps. A step is a function or file. Put the relative file path in "file".
- Edges connect a touchpoint id (source) to a step id (target), type "traces", with order starting at 1.
- If this is a multi-component ecosystem: features may start in one program and continue in another (UI → API → worker). Include touchpoints of kind "api" or "data" for the handoff. Trace steps in each component that participates. When the hop is only over the network or a queue and you cannot see a shared function call, add a gap step (gap:true) naming the API/route/topic/table instead of inventing a fake in-process call.
Output shape:
{"version":"1.0.0","kind":"feature-trace","project":{"name":"..."},"summary":"one paragraph","features":[{"id":"feature:open","name":"Open a project","summary":"...","touchpointIds":["tp:open"],"flowIds":[],"confidence":"high"}],"touchpoints":[{"id":"tp:open","featureId":"feature:open","kind":"ui","subKind":"button","label":"Open existing","summary":"...","direction":"input","confidence":"high","evidence":[{"file":"src/app.ts","line":1}]}],"steps":[{"id":"fn:src/app.ts:open","label":"open","summary":"...","file":"src/app.ts","line":1,"role":"function"}],"edges":[{"source":"tp:open","target":"fn:src/app.ts:open","touchpointId":"tp:open","type":"traces","order":1}]}
${SHARED_RULES(ctx.outPath)}`;
    case "architecture":
      return `${head}

Task: write a plain-language architecture picture (C4 containers), for a reader who is not a programmer.
- Zones are places things run, left to right. kind is one of "user-devices", "home-network", "company-cloud", "other-companies", "other".
- Containers are the programs, devices, and outside services. Say what each is for, where it runs, and what it stores.
- Connections say what is sent, how, and whether it is one-way or two-way. Mark onDiagram true for the important ones (at most 12).
- Add one flow of 3-6 steps that tells the main story, plus unknowns you could not confirm.
- If this is a multi-component ecosystem: give each independent program (frontend, backend, microservice, worker, desktop/mobile app, etc.) its own container even when they live in the same opened folder and do not import each other's code. Prefer connections whose method matches real integration (HTTPS, gRPC, WebSocket, message queue, shared database, files) over implying one monolithic process. Put shared databases, brokers, and third-party APIs as their own containers when they matter. Mention in the summary that these parts integrate by communication, not by shared source.
Output shape:
{"version":"1.0.0","kind":"architecture","project":{"name":"...","description":"..."},"summary":"one paragraph","zones":[{"id":"user-devices","name":"User's devices","kind":"user-devices"}],"containers":[{"id":"app","name":"Phone app","productName":"","zoneId":"user-devices","external":false,"purpose":{"text":"..."},"location":{"text":"the phone"},"languages":[{"name":"TypeScript"}],"dataStored":{"text":"none"},"offline":{"answer":"No","note":""},"confidence":"Likely"}],"connections":[{"id":"c1","from":"app","to":"api","what":"saved maps","method":"HTTPS","direction":"two-way","optional":false,"onDiagram":true,"confidence":"Likely"}],"flow":{"name":"Open and browse","steps":[{"order":1,"text":"..."}]},"unknowns":[{"item":"...","whereToLook":"..."}],"glossary":[{"term":"API","plain":"a fixed way for one program to ask another for work"}]}
${SHARED_RULES(ctx.outPath)}`;
    case "ui":
      return `${head}

Task: map the graphical user interface (GUI) of this project, page by page, as a layout the Sync Rate UI canvas can show and edit.
- If the project has no GUI (only a library, CLI, or server), write {"version":"1.0.0","kind":"ui-canvas","projectName":"...","hasGui":false,"summary":"why there is no GUI","pages":[]}.
- A page is one screen, route, window, dialog, or major panel. Aim for the 3-20 pages that matter.
${uiCanvasAgentGuide()}
- label is a short name, text is the visible text (if any), purpose is one plain sentence saying what it is for.
- Put the relative source file (and line when known) that renders the page or element in "file" and "line".
- Add "refs": an array of code spots that interact with the page or element (click handlers, state setters, event listeners, helpers). Each ref is {"file":"...","line":1,"label":"onClickSave","role":"handler"|"render"|"state"|"style"|"other"}. Prefer real function names for label.
Output shape:
{"version":"1.0.0","kind":"ui-canvas","projectName":"...","hasGui":true,"summary":"one paragraph","pages":[{"id":"page:home","name":"Home","route":"/","purpose":"...","width":1280,"height":800,"file":"src/Home.tsx","line":1,"refs":[{"file":"src/router.tsx","line":20,"label":"HomeRoute","role":"render"}],"elements":[{"id":"el:home:save","kind":"button","label":"Save","text":"Save","purpose":"...","x":40,"y":24,"w":120,"h":40,"file":"src/Home.tsx","line":40,"refs":[{"file":"src/Home.tsx","line":88,"label":"onSave","role":"handler"},{"file":"src/store.ts","line":12,"label":"setDraft","role":"state"}]},{"id":"el:home:title","kind":"text","label":"Title","text":"Home","purpose":"Page heading","x":40,"y":80,"w":200,"h":32},{"id":"el:home:panel","kind":"rectangle","label":"Panel","text":"","purpose":"Content panel chrome","x":32,"y":120,"w":400,"h":240}]}]}
Rules:
- You are running non-interactively inside Sync Rate. Do not ask questions or wait for confirmation.
- Do not modify any project source files. The only file you may write is: ${ctx.outPath}
- Write strict JSON only to that file, then reply with one short sentence.`;
    case "tour":
      return `${head}${ctx.flowsPath ? `\nFlows already mapped are in ${ctx.flowsPath}; use them to pick the story.` : ""}

Task: write a guided tour of this project for a beginner (a kid learning to code should be able to follow it).
- 6 to 12 steps, in the order someone should read the code: start where the program starts, follow the main story, end with the parts that are fun to change.
- Each step has a short title, a description of 2-4 plain sentences that says what this part does and why it matters, and nodeIds: 1-3 node ids copied exactly from ${ctx.codeMapPath} (file ids look like file:<path>; function ids are the "id" of nodes with type "function").
- Optional "languageLesson": one sentence teaching a programming idea that shows up in this step.
- If this is a multi-component ecosystem: say early that there are several programs in this folder that work together. Tour one clear path across them (for example UI → API → data) and, in the descriptions, explain in kid-friendly words that these parts talk with messages or APIs even when they do not share the same code. Include at least one step per important component when the digest has files for it.
Output shape: {"tour":[{"order":1,"title":"Where it starts","description":"...","nodeIds":["file:main.js"],"languageLesson":"..."}]}
Rules:
- You are running non-interactively inside Sync Rate. Do not ask questions or wait for confirmation.
- Do not modify any project source files. The only file you may write is: ${ctx.outPath}
- Write strict JSON only to that file, then reply with one short sentence.`;
    case "summaries":
      return `${head}

Task: write plain-language summaries for the most important files.
- Pick up to 60 files that matter most (entry points, heavily imported files, core logic).
- One or two sentences each that say what the file does and why it exists. Also choose a complexity.
- If this is a multi-component ecosystem: cover entry points and integration edges for each major component (not only the busiest single package). When a file is an API client, route handler, message publisher/consumer, or config that names another service, say which other component it talks to and how (API, queue, database, …) in the summary.
- Output shape: {"summaries":[{"id":"file:<path>","summary":"...","complexity":"simple"|"moderate"|"complex"}]}
Rules:
- You are running non-interactively inside Sync Rate. Do not ask questions or wait for confirmation.
- Do not modify any project source files. The only file you may write is: ${ctx.outPath}
- Write strict JSON only to that file, then reply with one short sentence.`;
  }
}

export function buildRetryPrompt(original: string, outPath: string): string {
  return `${original}

IMPORTANT: a previous attempt finished without writing ${outPath}. Do not ask anything. Write the file now.`;
}

/** Accepts plain JSON, or JSON wrapped in a markdown fence. */
export function readJsonLoose(file: string): unknown {
  const raw = fs.readFileSync(file, "utf8").trim();
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return JSON.parse(fenced ? fenced[1] : raw);
}

/** Fill envelope fields the agent tends to skip so validation focuses on content. */
export function withGraphDefaults(raw: unknown, base: KnowledgeGraph): Record<string, unknown> {
  const data = raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
  const project = data.project && typeof data.project === "object" ? (data.project as Record<string, unknown>) : {};
  data.version = typeof data.version === "string" ? data.version : "1.0.0";
  data.project = {
    ...base.project,
    ...project,
    analyzedAt: new Date().toISOString(),
  };
  for (const key of ["nodes", "edges", "layers", "tour"]) {
    if (!Array.isArray(data[key])) data[key] = [];
  }
  return data;
}

export interface SummaryEntry {
  id: string;
  summary: string;
  complexity?: "simple" | "moderate" | "complex";
}

export function parseSummaries(raw: unknown): SummaryEntry[] {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(data.summaries) ? data.summaries : Array.isArray(raw) ? raw : [];
  const out: SummaryEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.summary !== "string" || !r.summary.trim()) continue;
    const complexity = r.complexity === "simple" || r.complexity === "moderate" || r.complexity === "complex" ? r.complexity : undefined;
    out.push({ id: r.id, summary: r.summary.trim(), complexity });
  }
  return out;
}
