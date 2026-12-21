/**
 * Build mode. "propose" asks the agent for map changes (recorded as proposed,
 * nothing is written to the maps until the user accepts). "code" asks the agent
 * to change the source so it matches the accepted and edited maps.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { runCodeFirstSync } from "@sync-rate/analyzer";
import type { GraphStore } from "@sync-rate/graph-store";
import { NEEDS_BUILD, type ChangeRecord, type ChangeView } from "@sync-rate/schema/changes";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { uiCanvasAgentGuide } from "@sync-rate/schema/uiKinds";
import type { AgentProviderId } from "./agents.js";
import { resolveAgentBinary, runAgent, type AgentAccess, type AgentRunHandle } from "./srAgentRunner.js";
import { VIEW_FILES, loadChanges, reapplyChanges, recordProposal, resolveChanges } from "./srChanges.js";
import { buildRetryPrompt, readJsonLoose, writeCodeDigest } from "./srSyncPhases.js";

export type BuildTaskKind = "propose" | "code";

export interface BuildTask {
  id: string;
  kind: BuildTaskKind;
  projectRoot: string;
  projectId: string;
  status: "running" | "done" | "failed" | "stopped";
  /** Streamed agent reply. */
  text: string;
  log: string[];
  message?: string;
  error?: string;
  changeIds: string[];
  createdAt: string;
  endedAt?: string;
}

interface BaseInput {
  projectRoot: string;
  /** Agent CLI workspace (may be a subfolder of projectRoot). */
  agentCwd?: string;
  projectId: string;
  provider: AgentProviderId;
  model: string;
}

const MAX_TASKS = 20;

function readCodeMap(projectRoot: string): KnowledgeGraph | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(projectRoot, ".sync-rate", "code-map.json"), "utf8")) as KnowledgeGraph;
  } catch {
    return null;
  }
}

const VIEW_GUIDE = `How each map names things:
- "code-map": nodes with id, type (file | class | function | variable), name, summary, filePath. itemKind "node". For an add, parentId is the file or class id it goes under.
- "flows": nodes of type domain, flow, step. itemKind "node". For an add, parentId is the domain (for a flow) or flow (for a step).
- "architecture": itemKind "container" (fields name, purpose, location, dataStored, zoneId), "connection" (fields from, to, what, method, direction), or "zone".
- "feature-trace": itemKind "feature" (name, summary), "touchpoint" (label, summary, kind; parentId is the feature id), or "step" (label, summary, file, line; parentId is the touchpoint id).
- "ui": itemKind "page" (name, route, purpose, width, height) or "element" (kind, label, text, purpose, x, y, w, h; parentId is the page id).
${uiCanvasAgentGuide()}`;

const PLAN_DEPTH = `Plan with real product depth — not a thin sketch. The maps you propose are the blueprint the code step must follow later, so they must be specific enough to implement without guessing.

Required breakdown when a map is allowed:
1. architecture — name every major runtime boundary: zones, containers inside zones, and the connections (what moves, method, direction). Each container needs a clear purpose. Prefer 2–4 zones and 4–10 containers for a full product; smaller for a focused change.
2. feature-trace — break the request into user-facing features. For each feature add the touchpoints (UI, API, job, storage, etc.) and the important steps under those touchpoints. Steps should name the file/module that will own the work when known. Prefer 3–8 features for a full product; 1–4 for a focused change.
3. flows — for each important path, add a domain, a flow, and ordered steps (happy path and key failure/branch steps when they matter). Link steps to the same modules named in feature-trace / code-map.
4. code-map — list the real files to create or change (filePath), then the classes/functions that implement the features and flow steps. Every major touchpoint/step should land in at least one function or class. Prefer concrete paths like src/… matching the stack you choose.
5. ui — pages/screens with purpose and route, laid out with the Sync Rate UI canvas kinds (shapes + widgets). Place the main interactive controls and enough chrome (containers, text, rectangles) that the screen is buildable, not a sparse sketch.

Cross-map consistency rules:
- The same capability should appear as architecture containers + feature touchpoints + flow steps + code-map symbols + ui elements when those maps are allowed.
- Use stable, readable ids (feature:checkout, flow:checkout-pay, file:src/checkout/Pay.ts, fn:src/checkout/Pay.ts:charge, container:payments).
- Put the "why" and the intended behavior in each change's note and in item.summary / purpose fields — the code step reads those.
- Prefer one coherent stack and folder layout; do not invent conflicting module names across maps.`;

export type ProposePlanMode = "plan" | "quick";

function proposePrompt(ctx: {
  request: string;
  views: ChangeView[];
  digestPath: string;
  outPath: string;
  mapPaths: string[];
  pending: ChangeRecord[];
  proposed: ChangeRecord[];
  greenfield: boolean;
  planMode: ProposePlanMode;
}): string {
  const pending = ctx.pending.length
    ? `\nChanges already accepted and waiting for a build (do not repeat them):\n${ctx.pending.map((c) => `- [${c.view}] ${c.op} ${c.nodeId}: ${c.note}`).join("\n")}\n`
    : "";
  const openProposed = ctx.proposed.length
    ? `\nProposed changes still awaiting accept/reject (keep them; do not remove, rename, or re-propose these node ids):\n${ctx.proposed.map((c) => `- [${c.view}] ${c.op} ${c.nodeId}: ${c.label}`).join("\n")}\nOnly add NEW changes for this request. Previous proposals stay on the maps until the user accepts or rejects them.\n`
    : "";
  const mapsBlock = ctx.mapPaths.length
    ? `The current maps are:\n${ctx.mapPaths.map((p) => `- ${p}`).join("\n")}\nYou may read them for context. Do not edit map files or source files.`
    : `There are no saved maps yet. This is a brand-new / empty project. Do not look for existing node ids.`;
  const depthBlock =
    ctx.planMode === "plan"
      ? `\n${PLAN_DEPTH}\n`
      : `\nQuick mode: keep the proposal small and focused on this request only (usually 1–12 changes). Skip broad architecture/feature/flow expansion unless the user asked for it.\n`;
  const greenfieldRules =
    ctx.planMode === "plan"
      ? ctx.greenfield
        ? `
This is a greenfield design. Propose a first implementable version of the product as "add" changes across the allowed maps.
Cover architecture, feature-trace, flows, code-map, and ui whenever those views are allowed — not just one map.
Aim for a coherent first plan (about 20–60 adds for a full product; fewer only if the request is tiny). Prefer new unique ids like feature:defend, file:src/Game.ts, container:sim.
`
        : `
- Prefer a refined plan over a minimal sketch: include the supporting architecture, features, flows, and code symbols the request implies.
- Typical size: 8–40 changes depending on scope. Do not stop at a single vague node when the request needs a feature + flow + files.
- Use existing ids exactly for modify and remove. New ids must not clash with existing ones.
`
      : ctx.greenfield
        ? `
This is a greenfield design in quick mode. Propose only the essential first nodes for the request (about 3–15 adds). Prefer new unique ids like feature:defend, file:src/Game.ts.
`
        : `
- Keep it focused: the smallest set of changes that delivers the request (usually 1–12).
- Use existing ids exactly for modify and remove. New ids must not clash with existing ones (including open proposals above).
`;
  const summaryHint = ctx.planMode === "plan" ? "2–4 sentences covering architecture, main features, and key flows" : "one or two sentences about this change";
  return `You are Sync Rate in build mode (${ctx.planMode} mode). The user wants to ${ctx.greenfield ? "design a new program from scratch" : "change the design of their project"}. Propose map changes only; the code is updated later in a separate step.

Read ${ctx.digestPath} for a summary of the project.
${mapsBlock}

User request: ${ctx.request}

Only propose changes to these maps: ${ctx.views.join(", ")}.
${VIEW_GUIDE}
${depthBlock}${pending}${openProposed}${greenfieldRules}
Write strict JSON to ${ctx.outPath} with this shape:
{"summary":"${summaryHint}","changes":[
 {"view":"architecture","op":"add","nodeId":"zone:client","itemKind":"zone","label":"Game client","note":"...","item":{"name":"Game client","kind":"user-devices"}},
 {"view":"architecture","op":"add","nodeId":"container:sim","itemKind":"container","parentId":"zone:client","label":"Simulation","note":"...","item":{"name":"Simulation","purpose":"...","zoneId":"zone:client"}},
 {"view":"feature-trace","op":"add","nodeId":"feature:play","itemKind":"feature","label":"Play a round","note":"...","item":{"name":"Play a round","summary":"..."}},
 {"view":"flows","op":"add","nodeId":"domain:game","itemKind":"node","label":"Game","note":"...","item":{"type":"domain","name":"Game","summary":"..."}},
 {"view":"flows","op":"add","nodeId":"flow:play-round","itemKind":"node","parentId":"domain:game","label":"Play a round","note":"...","item":{"type":"flow","name":"Play a round","summary":"..."}},
 {"view":"code-map","op":"add","nodeId":"file:src/Game.ts","itemKind":"node","label":"Game.ts","note":"...","item":{"type":"file","name":"Game.ts","filePath":"src/Game.ts","summary":"..."}},
 {"view":"code-map","op":"add","nodeId":"fn:src/Game.ts:tick","itemKind":"node","parentId":"file:src/Game.ts","label":"tick","note":"...","item":{"type":"function","name":"tick","summary":"..."}}
]}
Rules:
- You are running non-interactively. Do not ask questions. Make reasonable choices and finish.
- Do not modify any project source files, map JSON files, or changes.json. The only file you may write is: ${ctx.outPath}
- Every "add" must include an "item" object.
- Order adds so parents come before children.
- Reply with one short sentence when done.`;
}

/** Snapshot map + changes files so a propose turn cannot permanently wipe open proposals. */
function snapshotSyncRateDesignFiles(dataDir: string): Map<string, string | null> {
  const files = [
    path.join(dataDir, "changes.json"),
    ...Object.values(VIEW_FILES).map((v) => path.join(dataDir, v.file)),
  ];
  const snap = new Map<string, string | null>();
  for (const file of files) {
    snap.set(file, fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);
  }
  return snap;
}

function restoreSyncRateDesignFiles(snap: Map<string, string | null>): void {
  for (const [file, content] of snap) {
    if (content === null) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, "utf8");
    }
  }
}

function locationOf(change: ChangeRecord, codeMap: KnowledgeGraph | null): string {
  const item = change.item ?? {};
  const file = String(item.filePath ?? item.file ?? "");
  if (file) return ` (${file}${item.line ? `:${item.line}` : ""})`;
  const node = codeMap?.nodes.find((n) => n.id === change.nodeId || n.id === change.parentId);
  if (node?.filePath) return ` (${node.filePath}${node.lineRange ? `:${node.lineRange[0]}` : ""})`;
  return "";
}

function describe(change: ChangeRecord, codeMap: KnowledgeGraph | null): string {
  const where = locationOf(change, codeMap);
  const head = `- [${change.view}] ${change.op} ${change.itemKind ?? "node"} "${change.label}" (id ${change.nodeId})${where}`;
  const lines = [head];
  if (change.note) lines.push(`  why: ${change.note}`);
  if (change.op === "modify" && change.field) {
    lines.push(`  ${change.field}: ${JSON.stringify(change.before ?? "")} -> ${JSON.stringify(change.after ?? "")}`);
  }
  if (change.op === "add" && change.item) lines.push(`  new: ${JSON.stringify(change.item).slice(0, 1200)}`);
  if (change.parentId) lines.push(`  under: ${change.parentId}`);
  return lines.join("\n");
}

function codePrompt(
  changes: ChangeRecord[],
  codeMap: KnowledgeGraph | null,
  digestPath: string | null,
  mapPaths: string[],
): string {
  const mapsBlock = mapPaths.length
    ? `\nAccepted design maps (read these; implement this blueprint, do not invent a different structure):\n${mapPaths.map((p) => `- ${p}`).join("\n")}\n`
    : "";
  return `You are Sync Rate in build mode. The user accepted a design plan on the maps. Update the source code so the running project matches that plan as closely as possible — same modules, features, and flows, not a simplified rewrite.
${digestPath ? `\nRead ${digestPath} for a summary of the code first.\n` : ""}${mapsBlock}
Changes to build (implement every item; do not skip architecture/feature/flow intent when it implies code):
${changes.map((c) => describe(c, codeMap)).join("\n")}

Rules:
- You are running non-interactively. Do not ask questions. Make reasonable choices and finish.
- Treat the accepted maps as the source of truth. Create or update the files, classes, and functions listed on the code-map; wire behavior described by features, flows, architecture purposes, and UI elements.
- Prefer the exact filePath values from code-map adds. Create missing folders/files rather than collapsing everything into one file.
- An edited summary or purpose describes what the code should do; change the code to match it.
- UI canvas elements are the layout blueprint: respect each element's kind (button, input, dropdown, rectangle, circle, line, text, …), position (x,y,w,h), and text/label when building or updating the GUI. An edit to position or text means the GUI layout or label should change.
${uiCanvasAgentGuide()}
- Keep style consistent with the existing project when one exists. Do not touch files under .sync-rate/ except by reading map digests.
- Do not commit or change git history.
- When done, reply with a short list of what you changed, one line per file.`;
}

export class BuildTaskManager {
  private tasks = new Map<string, BuildTask>();
  private handles = new Map<string, AgentRunHandle>();

  constructor(private store: GraphStore) {}

  get(id: string): BuildTask | undefined {
    return this.tasks.get(id);
  }

  stop(id: string): BuildTask | undefined {
    const task = this.tasks.get(id);
    if (task?.status === "running") {
      task.status = "stopped";
      this.handles.get(id)?.stop();
    }
    return task;
  }

  private busy(projectId: string): void {
    const running = [...this.tasks.values()].find((t) => t.projectId === projectId && t.status === "running");
    if (running) throw Object.assign(new Error("the agent is already working on this project"), { status: 409, taskId: running.id });
  }

  private create(kind: BuildTaskKind, input: BaseInput): BuildTask {
    this.busy(input.projectId);
    if (!resolveAgentBinary(input.provider)) throw Object.assign(new Error(`${input.provider} is not installed`), { status: 400 });
    const task: BuildTask = {
      id: crypto.randomBytes(6).toString("hex"),
      kind,
      projectRoot: input.projectRoot,
      projectId: input.projectId,
      status: "running",
      text: "",
      log: [],
      changeIds: [],
      createdAt: new Date().toISOString(),
    };
    this.tasks.set(task.id, task);
    const done = [...this.tasks.values()].filter((t) => t.status !== "running").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const old of done.slice(MAX_TASKS)) this.tasks.delete(old.id);
    return task;
  }

  private finish(task: BuildTask, status: BuildTask["status"], message?: string, error?: string): void {
    if (task.status === "stopped") status = "stopped";
    task.status = status;
    task.endedAt = new Date().toISOString();
    if (message) task.message = message;
    if (error) task.error = error;
    this.handles.delete(task.id);
  }

  private async turn(task: BuildTask, input: BaseInput, prompt: string, access: AgentAccess) {
    const handle = runAgent({
      provider: input.provider,
      model: input.model,
      prompt,
      cwd: input.agentCwd || input.projectRoot,
      access,
      onEvent: (e) => {
        if (e.kind === "text") task.text += e.text;
        else if (e.kind === "tool") task.log.push(`${e.name} ${e.status}${e.detail ? `: ${e.detail}` : ""}`.slice(0, 300));
        else if (e.kind === "error") task.log.push(e.message.slice(0, 300));
        if (task.log.length > 200) task.log.splice(0, task.log.length - 200);
      },
    });
    this.handles.set(task.id, handle);
    const outcome = await handle.promise;
    this.handles.delete(task.id);
    return outcome;
  }

  propose(input: BaseInput & { request: string; views: ChangeView[]; planMode?: ProposePlanMode }): BuildTask {
    const task = this.create("propose", input);
    void this.runPropose(task, input).catch((err) => this.finish(task, "failed", undefined, err instanceof Error ? err.message : String(err)));
    return task;
  }

  private async runPropose(
    task: BuildTask,
    input: BaseInput & { request: string; views: ChangeView[]; planMode?: ProposePlanMode },
  ): Promise<void> {
    const dataDir = path.join(input.projectRoot, ".sync-rate");
    const workDir = path.join(dataDir, "agent-work");
    fs.mkdirSync(workDir, { recursive: true });
    const codeMap = readCodeMap(input.projectRoot);
    const digestPath = path.join(workDir, "code-digest.md");
    const greenfield = !codeMap;
    const planMode: ProposePlanMode = input.planMode === "quick" ? "quick" : "plan";
    if (codeMap) writeCodeDigest(workDir, codeMap);
    else {
      fs.writeFileSync(
        digestPath,
        [
          `# New empty project: ${path.basename(input.projectRoot)}`,
          "",
          "There is no Code Map yet. The user is creating a program from scratch in this folder.",
          "Propose a first design as map \"add\" changes (architecture, features, flows, key files, UI) that match their request.",
          "Do not invent existing source files to edit — plan the nodes first; code comes after they accept.",
          "",
        ].join("\n"),
        "utf8",
      );
    }
    const outPath = path.join(workDir, "proposal.json");
    fs.rmSync(outPath, { force: true });
    const mapPaths = input.views.map((v) => path.join(dataDir, VIEW_FILES[v].file)).filter((p) => fs.existsSync(p));
    const live = loadChanges(input.projectRoot).changes;
    const pending = live.filter((c) => NEEDS_BUILD.has(c.status));
    const proposed = live.filter((c) => c.status === "proposed");
    const prompt = proposePrompt({
      request: input.request,
      views: input.views,
      digestPath,
      outPath,
      mapPaths,
      pending,
      proposed,
      greenfield,
      planMode,
    });

    // Propose must not permanently edit maps/changes — agents with write access sometimes do.
    const designSnap = snapshotSyncRateDesignFiles(dataDir);
    const stopped = () => task.status === "stopped";
    let outcome = await this.turn(task, input, prompt, "write");
    if (stopped()) {
      restoreSyncRateDesignFiles(designSnap);
      return this.finish(task, "stopped");
    }
    if (!fs.existsSync(outPath) && !outcome.authRequired) {
      task.log.push("proposal.json missing; asking the agent once more.");
      outcome = await this.turn(task, input, buildRetryPrompt(prompt, outPath), "write");
    }
    const proposalRaw = fs.existsSync(outPath) ? fs.readFileSync(outPath, "utf8") : null;
    restoreSyncRateDesignFiles(designSnap);
    try {
      await this.store.importDataDir(input.projectId, dataDir);
    } catch (err) {
      task.log.push(`map restore import: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (proposalRaw !== null) fs.writeFileSync(outPath, proposalRaw, "utf8");

    if (stopped()) return this.finish(task, "stopped");
    if (!fs.existsSync(outPath)) return this.finish(task, "failed", undefined, outcome.error ?? "the agent did not write proposal.json");

    const raw = readJsonLoose(outPath);
    const { ids, dropped } = recordProposal(input.projectRoot, input.request, raw);
    const allowed = new Set(input.views);
    const doc = loadChanges(input.projectRoot);
    const outside = doc.changes.filter((c) => ids.includes(c.id) && !allowed.has(c.view)).map((c) => c.id);
    if (outside.length) await resolveChanges(this.store, input.projectId, input.projectRoot, outside, "reject");
    task.changeIds = ids.filter((id) => !outside.includes(id));
    const skipped = dropped + outside.length;
    if (!task.changeIds.length) return this.finish(task, "failed", undefined, "the agent proposed no usable changes");
    this.finish(task, "done", `${task.changeIds.length} change(s) proposed${skipped ? `, ${skipped} skipped` : ""}`);
  }

  build(input: BaseInput & { ids?: string[]; access: AgentAccess }): BuildTask {
    const doc = loadChanges(input.projectRoot);
    const wanted = input.ids ? new Set(input.ids) : null;
    const changes = doc.changes.filter((c) => NEEDS_BUILD.has(c.status) && (!wanted || wanted.has(c.id)));
    if (!changes.length) throw Object.assign(new Error("nothing is waiting to be built"), { status: 400 });
    const task = this.create("code", input);
    task.changeIds = changes.map((c) => c.id);
    void this.runBuild(task, input, changes).catch((err) => this.finish(task, "failed", undefined, err instanceof Error ? err.message : String(err)));
    return task;
  }

  private async runBuild(task: BuildTask, input: BaseInput & { access: AgentAccess }, changes: ChangeRecord[]): Promise<void> {
    const workDir = path.join(input.projectRoot, ".sync-rate", "agent-work");
    fs.mkdirSync(workDir, { recursive: true });
    const dataDir = path.join(input.projectRoot, ".sync-rate");
    const codeMap = readCodeMap(input.projectRoot);
    const digestPath = codeMap ? writeCodeDigest(workDir, codeMap) : null;
    const views = [...new Set(changes.map((c) => c.view))];
    const mapPaths = views.map((v) => path.join(dataDir, VIEW_FILES[v].file)).filter((p) => fs.existsSync(p));
    const outcome = await this.turn(
      task,
      input,
      codePrompt(changes, codeMap, digestPath, mapPaths),
      input.access === "read" ? "write" : input.access,
    );
    if (task.status === "stopped") return this.finish(task, "stopped");
    if (!outcome.ok) return this.finish(task, "failed", undefined, outcome.error ?? "the agent stopped before finishing");

    // Rescan code-map from source, then re-apply accepted design adds before marking built
    // so the planned architecture / features / flows / code symbols stay on the maps.
    try {
      const result = runCodeFirstSync({ projectRoot: input.projectRoot });
      await this.store.importDataDir(input.projectId, result.dataDir);
      await reapplyChanges(this.store, input.projectId, input.projectRoot);
    } catch (err) {
      task.log.push(`rescan failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    await resolveChanges(this.store, input.projectId, input.projectRoot, task.changeIds, "built");
    this.finish(task, "done", `${task.changeIds.length} change(s) built`);
  }
}
