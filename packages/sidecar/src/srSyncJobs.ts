/**
 * Sync up jobs: code-first always runs first (no agent tokens), then the
 * selected agent phases run one at a time and publish validated graphs.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveScannerKind, runCodeFirstSync, type ScannerKind } from "@sync-rate/analyzer";
import type { GraphStore } from "@sync-rate/graph-store";
import { validateGraph } from "@sync-rate/schema/graphSchema";
import type { ChangeView } from "@sync-rate/schema/changes";
import { readArchitecture, readFeatureTrace, readUiCanvas } from "@sync-rate/schema/maps";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { AGENT_PROVIDERS, type AgentProviderId } from "./agents.js";
import { reapplyChanges } from "./srChanges.js";
import { parseTour, type TourDoc } from "./srProject.js";
import { resolveAgentBinary, runAgent, type AgentAccess, type AgentEvent, type AgentRunHandle } from "./srAgentRunner.js";
import {
  AGENT_PHASES,
  AGENT_PHASE_ORDER,
  DEFAULT_AGENT_PHASES,
  buildPhasePrompt,
  buildRetryPrompt,
  isAgentPhaseId,
  parseSummaries,
  readJsonLoose,
  withGraphDefaults,
  writeCodeDigest,
  type AgentPhaseId,
  type SyncPhaseId,
} from "./srSyncPhases.js";
import { writePluginSkeleton, type PluginSkeletonSpec } from "./srPluginSkeletons.js";

export type PhaseStatus = "pending" | "running" | "done" | "failed" | "skipped";
export type JobStatus = "running" | "done" | "failed" | "stopped";

/** Core agent phase ids plus drop-in plugin Sync Up phase ids. */
export type JobPhaseId = SyncPhaseId | (string & {});

export interface PhaseState {
  id: JobPhaseId;
  label: string;
  status: PhaseStatus;
  startedAt?: string;
  endedAt?: string;
  message?: string;
  tokens?: number;
}

export interface JobLogEntry {
  at: string;
  phase: JobPhaseId;
  kind: AgentEvent["kind"] | "info";
  text: string;
}

export interface SyncJob {
  id: string;
  projectRoot: string;
  /** Folder the agent CLI uses as cwd/workspace (may be a project subfolder). */
  agentCwd: string;
  projectId: string;
  dataDir: string;
  provider: AgentProviderId;
  model: string;
  access: AgentAccess;
  scanner: ScannerKind;
  status: JobStatus;
  phases: PhaseState[];
  log: JobLogEntry[];
  createdAt: string;
  endedAt?: string;
  error?: string;
  /** Graph kinds published by this job; the dashboard reloads these. */
  updatedKinds: string[];
}

export interface StartJobInput {
  projectRoot: string;
  projectId: string;
  projectName?: string;
  provider: AgentProviderId;
  model: string;
  access?: AgentAccess;
  /** Override agent workspace directory (defaults to projectRoot). */
  agentCwd?: string;
  /** Agent phase ids and/or plugin skeleton phase ids. */
  phases?: string[];
  /** Catalog of plugin Sync Up phases available for this run. */
  pluginPhases?: PluginSkeletonSpec[];
  scanner?: ScannerKind;
}


const PHASE_VIEW: Partial<Record<AgentPhaseId, ChangeView>> = {
  flows: "flows",
  "feature-trace": "feature-trace",
  architecture: "architecture",
  ui: "ui",
  summaries: "code-map",
};

const MAX_LOG = 500;
const MAX_JOBS = 30;

export class SyncJobManager {
  private jobs = new Map<string, SyncJob>();
  private handles = new Map<string, AgentRunHandle>();
  private stopRequested = new Set<string>();

  constructor(private store: GraphStore) {}

  list(): SyncJob[] {
    return [...this.jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): SyncJob | undefined {
    return this.jobs.get(id);
  }

  start(input: StartJobInput): SyncJob {
    const busy = this.list().find((j) => j.projectId === input.projectId && j.status === "running");
    if (busy) throw Object.assign(new Error("a sync job is already running for this project"), { status: 409, jobId: busy.id });

    const selected = input.phases ? new Set(input.phases) : null;
    const agentPhases = AGENT_PHASE_ORDER.filter((p) => (selected ? selected.has(p) : DEFAULT_AGENT_PHASES.includes(p)));
    const pluginCatalog = input.pluginPhases ?? [];
    const pluginPhases = pluginCatalog.filter((p) => (selected ? selected.has(p.id) : false));
    const scanner = resolveScannerKind(input.scanner);
    const job: SyncJob = {
      id: crypto.randomBytes(6).toString("hex"),
      projectRoot: input.projectRoot,
      agentCwd: input.agentCwd || input.projectRoot,
      projectId: input.projectId,
      dataDir: path.join(input.projectRoot, ".sync-rate"),
      provider: input.provider,
      model: input.model,
      access: input.access ?? "write",
      scanner,
      status: "running",
      phases: [
        {
          id: "code-first",
          label: scanner === "tree-sitter" ? "Code-first scan (Tree-sitter)" : "Code-first scan",
          status: "pending",
        },
        ...agentPhases.map((id) => ({ id, label: AGENT_PHASES[id].label, status: "pending" as PhaseStatus })),
        ...pluginPhases.map((p) => ({ id: p.id, label: p.label, status: "pending" as PhaseStatus })),
      ],
      log: [],
      createdAt: new Date().toISOString(),
      updatedKinds: [],
    };
    this.jobs.set(job.id, job);
    this.prune();
    void this.run(job, input.projectName, pluginPhases).catch((err) => {
      job.status = "failed";
      job.error = err instanceof Error ? err.message : String(err);
      job.endedAt = new Date().toISOString();
    });
    return job;
  }

  stop(id: string): SyncJob | undefined {
    const job = this.jobs.get(id);
    if (!job || job.status !== "running") return job;
    this.stopRequested.add(id);
    this.handles.get(id)?.stop();
    return job;
  }

  private prune(): void {
    const finished = this.list().filter((j) => j.status !== "running");
    for (const j of finished.slice(MAX_JOBS)) this.jobs.delete(j.id);
  }

  private log(job: SyncJob, phase: JobPhaseId, kind: JobLogEntry["kind"], text: string): void {
    job.log.push({ at: new Date().toISOString(), phase, kind, text: text.slice(0, 2000) });
    if (job.log.length > MAX_LOG) job.log.splice(0, job.log.length - MAX_LOG);
  }

  private phase(job: SyncJob, id: JobPhaseId): PhaseState {
    return job.phases.find((p) => p.id === id)!;
  }

  private begin(job: SyncJob, p: PhaseState): void {
    p.status = "running";
    p.startedAt = new Date().toISOString();
  }

  private end(p: PhaseState, status: PhaseStatus, message?: string): void {
    p.status = status;
    p.endedAt = new Date().toISOString();
    if (message) p.message = message;
  }

  private async run(job: SyncJob, projectName: string | undefined, pluginPhaseSpecs: PluginSkeletonSpec[]): Promise<void> {
    const first = this.phase(job, "code-first");
    this.begin(job, first);
    let codeMap: KnowledgeGraph;
    const name = projectName || path.basename(job.projectRoot);
    try {
      const result = runCodeFirstSync({ projectRoot: job.projectRoot, projectName: name, scanner: job.scanner });
      job.dataDir = result.dataDir;
      codeMap = result.knowledgeGraph;
      const kinds = await this.store.importDataDir(job.projectId, result.dataDir);
      job.updatedKinds.push(...kinds.filter((k) => !job.updatedKinds.includes(k)));
      for (const note of result.notes) this.log(job, "code-first", "info", note);
      const kept = await reapplyChanges(this.store, job.projectId, job.projectRoot, ["code-map"]);
      if (kept) this.log(job, "code-first", "info", `Kept ${kept} tracked edit(s) on the Code Map.`);
      this.end(first, "done", result.notes.join(" "));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.end(first, "failed", message);
      return this.finish(job, "failed", message);
    }

    const laterPhases = job.phases.filter((p) => p.id !== "code-first");
    if (!laterPhases.length) return this.finish(job, "done");

    const pluginById = new Map(pluginPhaseSpecs.map((p) => [p.id, p]));
    const isAgentPlugin = (id: string) => pluginById.get(id)?.mode === "agent";

    // Skeleton plugin phases write starter JSON without an agent.
    for (const p of laterPhases) {
      const spec = pluginById.get(p.id);
      if (!spec || isAgentPlugin(p.id)) continue;
      if (this.stopRequested.has(job.id)) {
        this.end(p, "skipped", "stopped");
        continue;
      }
      this.begin(job, p);
      try {
        const { message } = writePluginSkeleton(job.dataDir, spec, name);
        const raw = JSON.parse(fs.readFileSync(path.join(job.dataDir, spec.dataFile), "utf8"));
        await this.store.putGraph(job.projectId, spec.graphKind, raw);
        this.markKind(job, spec.graphKind);
        this.log(job, p.id, "info", message);
        this.end(p, "done", message);
      } catch (err) {
        this.end(p, "failed", err instanceof Error ? err.message : String(err));
      }
    }

    const agentPhaseStates = laterPhases.filter((p) => isAgentPhaseId(p.id) || isAgentPlugin(p.id));
    if (!agentPhaseStates.length) {
      if (this.stopRequested.has(job.id)) return this.finish(job, "stopped");
      const failed = laterPhases.filter((p) => p.status === "failed");
      return this.finish(job, failed.length && failed.length === laterPhases.length ? "failed" : "done", failed.length ? `${failed.length} phase(s) failed` : undefined);
    }

    if (!resolveAgentBinary(job.provider)) {
      const def = AGENT_PROVIDERS[job.provider];
      const message = `${def.label} is not installed (${def.installCommand}). Code Map is ready; agent phases skipped.`;
      for (const p of agentPhaseStates) this.end(p, "skipped", message);
      this.log(job, "code-first", "info", message);
      return this.finish(job, "done");
    }

    const workDir = path.join(job.dataDir, "agent-work");
    fs.mkdirSync(workDir, { recursive: true });
    const digestPath = writeCodeDigest(workDir, codeMap);
    const codeMapPath = path.join(job.dataDir, "code-map.json");

    for (const p of agentPhaseStates) {
      if (this.stopRequested.has(job.id)) {
        this.end(p, "skipped", "stopped");
        continue;
      }
      this.begin(job, p);

      if (isAgentPhaseId(p.id)) {
        const spec = AGENT_PHASES[p.id as AgentPhaseId];
        const outPath = path.join(workDir, spec.workFile);
        fs.rmSync(outPath, { force: true });
        const flowsPath = path.join(job.dataDir, AGENT_PHASES.flows.targetFile);
        const prompt = buildPhasePrompt(spec.id, {
          digestPath,
          codeMapPath,
          outPath,
          flowsPath: fs.existsSync(flowsPath) ? flowsPath : undefined,
        });

        let outcome = await this.runTurn(job, p, prompt);
        if (outcome.ok === false && (outcome.authRequired || outcome.stopped)) {
          this.end(p, outcome.stopped ? "skipped" : "failed", outcome.error);
          if (outcome.authRequired) {
            for (const rest of agentPhaseStates.filter((r) => r.status === "pending")) this.end(rest, "skipped", "agent sign-in required");
            return this.finish(job, "failed", outcome.error);
          }
          continue;
        }
        if (!fs.existsSync(outPath) && !this.stopRequested.has(job.id)) {
          this.log(job, p.id, "info", "Output file missing; asking the agent once more.");
          outcome = await this.runTurn(job, p, buildRetryPrompt(prompt, outPath));
        }
        if (this.stopRequested.has(job.id)) {
          this.end(p, "skipped", "stopped");
          continue;
        }
        if (!fs.existsSync(outPath)) {
          this.end(p, "failed", outcome.error ?? `agent did not write ${spec.workFile}`);
          continue;
        }
        try {
          const message = await this.publish(job, spec.id, outPath, codeMap);
          const view = PHASE_VIEW[spec.id];
          if (view) await reapplyChanges(this.store, job.projectId, job.projectRoot, [view]);
          this.end(p, "done", message);
        } catch (err) {
          this.end(p, "failed", err instanceof Error ? err.message : String(err));
        }
        continue;
      }

      const pluginSpec = pluginById.get(p.id)!;
      const handlers = pluginSpec.handlers;
      if (!handlers?.buildAgentPrompt || !handlers?.normalizeAgentDoc) {
        this.end(p, "failed", `plugin ${pluginSpec.pluginId} is missing syncPhaseHandlers for agent mode`);
        continue;
      }
      const workFile = pluginSpec.dataFile || `${pluginSpec.graphKind}.json`;
      const outPath = path.join(workDir, workFile);
      fs.rmSync(outPath, { force: true });
      const prompt = handlers.buildAgentPrompt({
        digestPath,
        codeMapPath,
        outPath,
        projectName: name,
        projectPath: job.projectRoot,
      });

      let outcome = await this.runTurn(job, p, prompt);
      if (outcome.ok === false && (outcome.authRequired || outcome.stopped)) {
        this.end(p, outcome.stopped ? "skipped" : "failed", outcome.error);
        if (outcome.authRequired) {
          for (const rest of agentPhaseStates.filter((r) => r.status === "pending")) this.end(rest, "skipped", "agent sign-in required");
          return this.finish(job, "failed", outcome.error);
        }
        continue;
      }
      if (!fs.existsSync(outPath) && !this.stopRequested.has(job.id)) {
        this.log(job, p.id, "info", "Output file missing; asking the agent once more.");
        outcome = await this.runTurn(job, p, buildRetryPrompt(prompt, outPath));
      }
      if (this.stopRequested.has(job.id)) {
        this.end(p, "skipped", "stopped");
        continue;
      }
      if (!fs.existsSync(outPath)) {
        this.end(p, "failed", outcome.error ?? `agent did not write ${workFile}`);
        continue;
      }
      try {
        const raw = readJsonLoose(outPath);
        const { doc, message } = handlers.normalizeAgentDoc(raw, name);
        fs.writeFileSync(path.join(job.dataDir, pluginSpec.dataFile), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
        await this.store.putGraph(job.projectId, pluginSpec.graphKind, doc);
        this.markKind(job, pluginSpec.graphKind);
        this.log(job, p.id, "info", message);
        this.end(p, "done", message);
      } catch (err) {
        this.end(p, "failed", err instanceof Error ? err.message : String(err));
      }
    }

    if (this.stopRequested.has(job.id)) return this.finish(job, "stopped");
    const failed = laterPhases.filter((p) => p.status === "failed");
    return this.finish(job, failed.length === laterPhases.length ? "failed" : "done", failed.length ? `${failed.length} phase(s) failed` : undefined);
  }

  private async runTurn(job: SyncJob, p: PhaseState, prompt: string) {
    const handle = runAgent({
      provider: job.provider,
      model: job.model,
      prompt,
      cwd: job.agentCwd,
      access: job.access,
      onEvent: (e) => {
        if (e.kind === "text") this.appendText(job, p.id, e.text);
        else if (e.kind === "tool") this.log(job, p.id, "tool", `${e.name} ${e.status}${e.detail ? `: ${e.detail}` : ""}`);
        else if (e.kind === "error") this.log(job, p.id, "error", e.message);
        else if (e.kind === "init") this.log(job, p.id, "init", `session ${e.sessionId ?? "?"}${e.model ? ` (${e.model})` : ""}`);
        else if (e.kind === "log" && e.stream === "stderr") this.log(job, p.id, "log", e.line);
        else if (e.kind === "usage" && e.totalTokens) p.tokens = (p.tokens ?? 0) + e.totalTokens;
      },
    });
    this.handles.set(job.id, handle);
    const outcome = await handle.promise;
    this.handles.delete(job.id);
    if (!outcome.ok && outcome.error) this.log(job, p.id, "error", outcome.error);
    return outcome;
  }

  /** Merge streamed text into the previous text entry so the log stays readable. */
  private appendText(job: SyncJob, phase: JobPhaseId, text: string): void {
    const last = job.log[job.log.length - 1];
    if (last && last.kind === "text" && last.phase === phase && last.text.length < 2000) last.text += text;
    else this.log(job, phase, "text", text);
  }

  private async publish(job: SyncJob, phase: AgentPhaseId, outPath: string, codeMap: KnowledgeGraph): Promise<string> {
    const spec = AGENT_PHASES[phase];
    const raw = readJsonLoose(outPath);

    if (phase === "feature-trace") {
      const doc = readFeatureTrace(raw);
      if (!doc) throw new Error("feature trace needs a features list");
      fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
      await this.store.putGraph(job.projectId, spec.kind, doc as unknown as Record<string, unknown>);
      this.markKind(job, spec.kind);
      return `${doc.features.length} features, ${doc.touchpoints.length} touchpoints`;
    }

    if (phase === "ui") {
      const doc = readUiCanvas(raw);
      if (!doc) throw new Error("UI map needs a pages list");
      fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
      await this.store.putGraph(job.projectId, spec.kind, doc as unknown as Record<string, unknown>);
      this.markKind(job, spec.kind);
      return doc.hasGui ? `${doc.pages.length} pages, ${doc.pages.reduce((n, p) => n + p.elements.length, 0)} elements` : "no GUI found";
    }

    if (phase === "architecture") {
      const doc = readArchitecture(raw);
      if (!doc) throw new Error("architecture needs containers");
      fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
      await this.store.putGraph(job.projectId, spec.kind, doc as unknown as Record<string, unknown>);
      this.markKind(job, spec.kind);
      return `${doc.containers.length} containers, ${doc.connections.length} connections`;
    }

    if (phase === "tour") {
      const steps = parseTour(raw, codeMap);
      if (!steps.length) throw new Error("the agent's tour had no usable steps");
      const doc: TourDoc = { version: "1.0.0", generatedBy: "agent", generatedAt: new Date().toISOString(), steps };
      fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
      this.markKind(job, "tour");
      return `${steps.length} tour steps`;
    }

    if (phase === "summaries") {
      const entries = parseSummaries(raw);
      if (!entries.length) throw new Error("no usable summaries in agent output");
      const byId = new Map(entries.map((e) => [e.id, e]));
      let applied = 0;
      const nodes = codeMap.nodes.map((n) => {
        const hit = byId.get(n.id);
        if (!hit) return n;
        applied++;
        return { ...n, summary: hit.summary, complexity: hit.complexity ?? n.complexity };
      });
      const merged: KnowledgeGraph = { ...codeMap, nodes };
      fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(merged, null, 2)}\n`, "utf8");
      await this.store.putGraph(job.projectId, spec.kind, merged);
      this.markKind(job, spec.kind);
      return `${applied} summaries applied`;
    }

    const result = validateGraph(withGraphDefaults(raw, codeMap));
    if (!result.success || !result.data) {
      throw new Error(`invalid graph: ${result.fatal ?? result.errors?.slice(0, 3).join("; ") ?? "unknown error"}`);
    }
    const graph = result.data;
    if (!graph.nodes.length) throw new Error("agent returned an empty graph");
    fs.writeFileSync(path.join(job.dataDir, spec.targetFile), `${JSON.stringify(graph, null, 2)}\n`, "utf8");
    await this.store.putGraph(job.projectId, spec.kind, graph);
    this.markKind(job, spec.kind);
    const dropped = result.issues.filter((i) => i.level === "dropped").length;
    return `${graph.nodes.length} nodes, ${graph.edges.length} edges${dropped ? `, ${dropped} invalid items dropped` : ""}`;
  }

  private markKind(job: SyncJob, kind: string): void {
    if (!job.updatedKinds.includes(kind)) job.updatedKinds.push(kind);
  }

  private finish(job: SyncJob, status: JobStatus, error?: string): void {
    job.status = status;
    job.endedAt = new Date().toISOString();
    if (error) job.error = error;
    this.stopRequested.delete(job.id);
    this.handles.delete(job.id);
  }
}
