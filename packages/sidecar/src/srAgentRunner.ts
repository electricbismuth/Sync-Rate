/**
 * Runs one headless agent turn for any supported CLI and normalizes its
 * NDJSON stream into AgentEvent values. Never goes through a shell.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AGENT_PROVIDERS, type AgentProviderId } from "./agents.js";

/**
 * read = no edits; write = edits + routine tools the CLI can auto-allow headlessly;
 * full = every tool auto-approved (widest / most dangerous CLI flags).
 */
export type AgentAccess = "read" | "write" | "full";

export type AgentEvent =
  | { kind: "init"; sessionId?: string; model?: string }
  | { kind: "text"; text: string }
  | { kind: "tool"; name: string; status: "started" | "done" | "failed"; detail?: string }
  | { kind: "usage"; inputTokens?: number; outputTokens?: number; totalTokens?: number }
  | { kind: "error"; message: string; auth?: boolean }
  | { kind: "log"; stream: "stdout" | "stderr"; line: string }
  | { kind: "result"; ok: boolean; text: string; sessionId?: string };

export interface AgentRunOptions {
  provider: AgentProviderId;
  model?: string;
  prompt: string;
  cwd: string;
  access?: AgentAccess;
  idleTimeoutMs?: number;
  hardTimeoutMs?: number;
  env?: Record<string, string>;
  onEvent?: (event: AgentEvent) => void;
}

export interface AgentRunOutcome {
  ok: boolean;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  text: string;
  sessionId?: string;
  totalTokens: number;
  authRequired: boolean;
  timedOut: "idle" | "hard" | null;
  stopped: boolean;
  error?: string;
  stderrTail: string;
}

export interface AgentRunHandle {
  promise: Promise<AgentRunOutcome>;
  stop: () => void;
}

const AUTH_RE =
  /authentication required|not (logged|signed) in|please (log|sign) ?in|login required|unauthori[sz]ed|invalid api key|api key not (found|set)|GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|auth(entication)? (failed|error)/i;

const EXTRA_BIN_DIRS = [
  path.join(os.homedir(), ".local", "bin"),
  path.join(os.homedir(), ".npm-global", "bin"),
  path.join(os.homedir(), ".bun", "bin"),
  "/usr/local/bin",
  "/opt/homebrew/bin",
];

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Env override first, then PATH, then common per-user install folders. */
export function resolveAgentBinary(provider: AgentProviderId): string | null {
  const def = AGENT_PROVIDERS[provider];
  for (const key of def.binEnv) {
    const value = process.env[key];
    if (value && isExecutable(value)) return value;
  }
  const dirs = [...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean), ...EXTRA_BIN_DIRS];
  const exts = process.platform === "win32" ? ["", ".cmd", ".exe"] : [""];
  for (const name of def.binNames) {
    for (const dir of dirs) {
      for (const ext of exts) {
        const candidate = path.join(dir, name + ext);
        if (isExecutable(candidate)) return candidate;
      }
    }
  }
  return null;
}

function modelArg(model: string | undefined): string | null {
  if (!model || model === "default" || model === "auto") return null;
  return model;
}

export function buildAgentArgs(
  provider: AgentProviderId,
  opts: { prompt: string; cwd: string; model?: string; access: AgentAccess },
): { args: string[]; env: Record<string, string> } {
  const model = modelArg(opts.model);
  const { prompt, cwd, access } = opts;
  switch (provider) {
    case "cursor": {
      const args = ["-p", "--output-format", "stream-json", "--trust", "--workspace", cwd];
      if (access === "read") args.push("--mode", "ask");
      if (access === "full") args.push("--force", "--sandbox", "disabled");
      if (model) args.push("--model", model);
      args.push(prompt);
      return { args, env: {} };
    }
    case "claude": {
      // acceptEdits auto-allows file edits + a few filesystem Bash commands only;
      // other shell still prompts and hangs headless. `auto` uses the classifier instead.
      const mode = access === "read" ? "plan" : access === "full" ? "bypassPermissions" : "auto";
      const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", mode];
      if (model) args.push("--model", model);
      args.push(prompt);
      return { args, env: {} };
    }
    case "codex": {
      const sandbox = access === "read" ? "read-only" : access === "full" ? "danger-full-access" : "workspace-write";
      const args = ["exec", "--json", "--skip-git-repo-check", "-C", cwd, "-s", sandbox];
      if (model) args.push("-m", model);
      args.push(prompt);
      return { args, env: {} };
    }
    case "gemini": {
      // auto_edit = file edits only (shell still prompts / is omitted headless).
      // Gemini has no sandboxed middle mode — shell needs full → yolo.
      // --yolo and --approval-mode cannot be combined; yolo also turns on the sandbox by default.
      const approval = access === "read" ? "default" : access === "full" ? "yolo" : "auto_edit";
      const args = ["--prompt", prompt, "--output-format", "stream-json", "--approval-mode", approval];
      if (model) args.push("--model", model);
      return { args, env: { GEMINI_CLI_TRUST_WORKSPACE: "true" } };
    }
    case "antigravity": {
      // Sync Rate writes proposal/sync JSON under `.sync-rate/` (a leading-dot path).
      // Antigravity still prompts for those writes in auto/accept-edits, which hangs
      // headless — so Write uses --dangerously-skip-permissions like Full.
      const args = ["-p", prompt, "--output-format", "stream-json", "--disable-slash-commands"];
      if (access === "read") args.push("--mode", "plan");
      if (access === "write" || access === "full") args.push("--dangerously-skip-permissions");
      if (model) args.push("--model", model);
      return { args, env: {} };
    }
  }
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

type Normalizer = (msg: Record<string, unknown>) => AgentEvent[];

/** Cursor and Claude Code share the system / assistant / user / result envelope. */
function normalizeCursorOrClaude(msg: Record<string, unknown>): AgentEvent[] {
  const out: AgentEvent[] = [];
  const type = str(msg.type);
  if (type === "system" && msg.subtype === "init") {
    out.push({ kind: "init", sessionId: str(msg.session_id), model: str(msg.model) });
  } else if (type === "assistant") {
    const content = obj(msg.message).content;
    if (Array.isArray(content)) {
      for (const block of content.map(obj)) {
        if (block.type === "text" && str(block.text)) out.push({ kind: "text", text: String(block.text) });
        if (block.type === "tool_use") out.push({ kind: "tool", name: str(block.name) ?? "tool", status: "started" });
      }
    }
  } else if (type === "user") {
    const content = obj(msg.message).content;
    if (Array.isArray(content)) {
      for (const block of content.map(obj)) {
        if (block.type === "tool_result") {
          out.push({ kind: "tool", name: "tool", status: block.is_error ? "failed" : "done" });
        }
      }
    }
  } else if (type === "tool_call") {
    const call = obj(msg.tool_call);
    const name = Object.keys(call)[0]?.replace(/ToolCall$/, "") ?? "tool";
    out.push({ kind: "tool", name, status: msg.subtype === "started" ? "started" : "done" });
  } else if (type === "result") {
    const usage = obj(msg.usage);
    const input = num(usage.input_tokens);
    const output = num(usage.output_tokens);
    if (input !== undefined || output !== undefined) {
      out.push({ kind: "usage", inputTokens: input, outputTokens: output, totalTokens: (input ?? 0) + (output ?? 0) });
    }
    const ok = msg.is_error !== true && (msg.subtype === undefined || msg.subtype === "success");
    if (!ok) out.push({ kind: "error", message: str(msg.result) || str(msg.subtype) || "agent reported an error" });
    out.push({ kind: "result", ok, text: str(msg.result) ?? "", sessionId: str(msg.session_id) });
  }
  return out;
}

function normalizeCodex(msg: Record<string, unknown>): AgentEvent[] {
  const out: AgentEvent[] = [];
  const type = str(msg.type);
  if (type === "thread.started") out.push({ kind: "init", sessionId: str(msg.thread_id) });
  else if (type === "item.started" || type === "item.completed") {
    const item = obj(msg.item);
    const itemType = str(item.type);
    if (itemType === "agent_message" && type === "item.completed" && str(item.text)) {
      out.push({ kind: "text", text: String(item.text) });
    } else if (itemType === "command_execution") {
      const failed = type === "item.completed" && num(item.exit_code) !== undefined && item.exit_code !== 0;
      out.push({
        kind: "tool",
        name: "shell",
        status: type === "item.started" ? "started" : failed ? "failed" : "done",
        detail: str(item.command),
      });
    } else if (itemType === "file_change" || itemType === "mcp_tool_call" || itemType === "web_search") {
      out.push({ kind: "tool", name: itemType, status: type === "item.started" ? "started" : "done" });
    } else if (itemType === "error" && str(item.message)) {
      out.push({ kind: "error", message: String(item.message) });
    }
  } else if (type === "turn.completed") {
    const usage = obj(msg.usage);
    const input = num(usage.input_tokens);
    const output = num(usage.output_tokens);
    out.push({ kind: "usage", inputTokens: input, outputTokens: output, totalTokens: (input ?? 0) + (output ?? 0) });
    out.push({ kind: "result", ok: true, text: "" });
  } else if (type === "turn.failed") {
    const message = str(obj(msg.error).message) ?? "turn failed";
    out.push({ kind: "error", message });
    out.push({ kind: "result", ok: false, text: "" });
  } else if (type === "error" && str(msg.message)) {
    out.push({ kind: "error", message: String(msg.message) });
  }
  return out;
}

function makeGeminiNormalizer(): Normalizer {
  const toolNames = new Map<string, string>();
  return (msg) => {
    const out: AgentEvent[] = [];
    const type = str(msg.type);
    if (type === "init") out.push({ kind: "init", sessionId: str(msg.session_id), model: str(msg.model) });
    else if (type === "message") {
      if (msg.role !== "user" && str(msg.content)) out.push({ kind: "text", text: String(msg.content) });
    } else if (type === "tool_use") {
      const name = str(msg.tool_name) ?? "tool";
      if (str(msg.tool_id)) toolNames.set(String(msg.tool_id), name);
      out.push({ kind: "tool", name, status: "started" });
    } else if (type === "tool_result") {
      const name = toolNames.get(str(msg.tool_id) ?? "") ?? "tool";
      const failed = msg.status === "error";
      out.push({ kind: "tool", name, status: failed ? "failed" : "done", detail: failed ? str(obj(msg.error).message) : undefined });
    } else if (type === "error") {
      out.push({ kind: "error", message: str(msg.message) ?? "gemini error" });
    } else if (type === "result") {
      const stats = obj(msg.stats);
      out.push({
        kind: "usage",
        inputTokens: num(stats.input_tokens),
        outputTokens: num(stats.output_tokens),
        totalTokens: num(stats.total_tokens),
      });
      const ok = msg.status !== "error";
      if (!ok) out.push({ kind: "error", message: str(obj(msg.error).message) ?? "gemini run failed" });
      out.push({ kind: "result", ok, text: str(msg.response) ?? "" });
    }
    return out;
  };
}

function makeAntigravityNormalizer(): Normalizer {
  const toolSteps = new Set<number>();
  return (msg) => {
    const out: AgentEvent[] = [];
    const event = str(msg.event);
    if (event === "init") {
      out.push({ kind: "init", sessionId: str(msg.conversation_id), model: str(obj(msg.init).model) });
    } else if (event === "step_update") {
      const step = obj(msg.step_update);
      const stepType = str(step.step_type);
      if (stepType === "agent_response" && str(step.text_delta)) {
        out.push({ kind: "text", text: String(step.text_delta) });
      } else if (stepType === "tool") {
        const index = num(step.step_index) ?? -1;
        const info = obj(step.tool_info);
        const name = str(step.tool_name) ?? str(info.name) ?? "tool";
        if (step.state === "ACTIVE" && !toolSteps.has(index)) {
          toolSteps.add(index);
          out.push({ kind: "tool", name, status: "started" });
        } else if (step.state === "DONE") {
          const err = obj(info.error);
          out.push({ kind: "tool", name, status: str(err.message) ? "failed" : "done", detail: str(err.message) });
        }
      }
    } else if (event === "result") {
      const result = obj(msg.result);
      const usage = obj(result.usage);
      out.push({
        kind: "usage",
        inputTokens: num(usage.input_tokens),
        outputTokens: num(usage.output_tokens),
        totalTokens: num(usage.total_tokens),
      });
      const status = str(result.status) ?? "ERROR";
      const ok = status === "SUCCESS";
      if (!ok) {
        const hint = status === "WAITING" ? " (the agent stopped to wait for approval; try Full access)" : "";
        out.push({ kind: "error", message: `${str(result.error) || status}${hint}` });
      }
      out.push({ kind: "result", ok, text: str(result.response) ?? "", sessionId: str(result.conversation_id) });
    }
    return out;
  };
}

function normalizerFor(provider: AgentProviderId): Normalizer {
  if (provider === "codex") return normalizeCodex;
  if (provider === "gemini") return makeGeminiNormalizer();
  if (provider === "antigravity") return makeAntigravityNormalizer();
  return normalizeCursorOrClaude;
}

function killTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    if (process.platform !== "win32") process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      /* already gone */
    }
  }
}

export function runAgent(opts: AgentRunOptions): AgentRunHandle {
  const access = opts.access ?? "write";
  const idleMs = opts.idleTimeoutMs ?? 5 * 60_000;
  const hardMs = opts.hardTimeoutMs ?? 30 * 60_000;
  const emit = (e: AgentEvent) => opts.onEvent?.(e);

  let child: ChildProcess | null = null;
  let stopped = false;
  let timedOut: "idle" | "hard" | null = null;

  const promise = new Promise<AgentRunOutcome>((resolve) => {
    const bin = resolveAgentBinary(opts.provider);
    const base: AgentRunOutcome = {
      ok: false,
      exitCode: null,
      signal: null,
      text: "",
      totalTokens: 0,
      authRequired: false,
      timedOut: null,
      stopped: false,
      stderrTail: "",
    };
    if (!bin) {
      const def = AGENT_PROVIDERS[opts.provider];
      const error = `${def.label} not found. Install: ${def.installCommand}`;
      emit({ kind: "error", message: error });
      resolve({ ...base, error });
      return;
    }

    const { args, env } = buildAgentArgs(opts.provider, { prompt: opts.prompt, cwd: opts.cwd, model: opts.model, access });
    const normalize = normalizerFor(opts.provider);
    let streamedText = "";
    let resultText = "";
    let resultOk: boolean | null = null;
    let sessionId: string | undefined;
    let totalTokens = 0;
    let authRequired = false;
    let lastError: string | undefined;
    let stderrTail = "";
    let stdoutBuf = "";
    let stderrBuf = "";

    const handle = (e: AgentEvent) => {
      if (e.kind === "init" && e.sessionId) sessionId = e.sessionId;
      if (e.kind === "text") streamedText += e.text;
      if (e.kind === "usage" && e.totalTokens) totalTokens += e.totalTokens;
      if (e.kind === "error") {
        lastError = e.message;
        if (AUTH_RE.test(e.message)) {
          authRequired = true;
          e = { ...e, auth: true };
        }
      }
      if (e.kind === "result") {
        resultOk = e.ok;
        if (e.text) resultText = e.text;
        if (e.sessionId) sessionId = e.sessionId;
      }
      emit(e);
    };

    const onStdoutLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        if (AUTH_RE.test(trimmed)) handle({ kind: "error", message: trimmed });
        else emit({ kind: "log", stream: "stdout", line: trimmed });
        return;
      }
      for (const e of normalize(obj(parsed))) handle(e);
    };

    const onStderrLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      stderrTail = `${stderrTail}\n${trimmed}`.slice(-4000);
      if (AUTH_RE.test(trimmed)) authRequired = true;
      emit({ kind: "log", stream: "stderr", line: trimmed });
    };

    const proc = spawn(bin, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...env, ...opts.env, NO_COLOR: "1", FORCE_COLOR: "0", CI: process.env.CI ?? "1" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    child = proc;

    let idleTimer: NodeJS.Timeout | null = null;
    const bumpIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        timedOut = "idle";
        terminate();
      }, idleMs);
    };
    const hardTimer = setTimeout(() => {
      timedOut = "hard";
      terminate();
    }, hardMs);
    bumpIdle();

    proc.stdout?.on("data", (chunk: Buffer) => {
      bumpIdle();
      stdoutBuf += chunk.toString("utf8");
      let nl: number;
      while ((nl = stdoutBuf.indexOf("\n")) >= 0) {
        onStdoutLine(stdoutBuf.slice(0, nl));
        stdoutBuf = stdoutBuf.slice(nl + 1);
      }
    });
    proc.stderr?.on("data", (chunk: Buffer) => {
      bumpIdle();
      stderrBuf += chunk.toString("utf8");
      let nl: number;
      while ((nl = stderrBuf.indexOf("\n")) >= 0) {
        onStderrLine(stderrBuf.slice(0, nl));
        stderrBuf = stderrBuf.slice(nl + 1);
      }
    });

    const finish = (exitCode: number | null, signal: NodeJS.Signals | null, spawnError?: string) => {
      if (idleTimer) clearTimeout(idleTimer);
      clearTimeout(hardTimer);
      if (stdoutBuf) onStdoutLine(stdoutBuf);
      if (stderrBuf) onStderrLine(stderrBuf);
      stdoutBuf = stderrBuf = "";
      const ok = !spawnError && !stopped && !timedOut && exitCode === 0 && resultOk !== false;
      let error = spawnError ?? lastError;
      if (stopped) error = "stopped";
      else if (timedOut) error = timedOut === "idle" ? `no output for ${Math.round(idleMs / 1000)}s` : `exceeded ${Math.round(hardMs / 60000)} min`;
      else if (!ok && !error) error = stderrTail.trim().split("\n").pop() || `exit code ${exitCode}`;
      if (authRequired) error = `${error ?? "authentication required"}. ${AGENT_PROVIDERS[opts.provider].authHint}`;
      resolve({
        ok,
        exitCode,
        signal,
        text: resultText || streamedText,
        sessionId,
        totalTokens,
        authRequired,
        timedOut,
        stopped,
        error: ok ? undefined : error,
        stderrTail,
      });
    };

    let done = false;
    proc.on("error", (err) => {
      if (done) return;
      done = true;
      finish(null, null, err.message);
    });
    proc.on("close", (code, signal) => {
      if (done) return;
      done = true;
      finish(code, signal);
    });
  });

  function terminate() {
    if (!child) return;
    const target = child;
    killTree(target, "SIGTERM");
    setTimeout(() => killTree(target, "SIGKILL"), 5000).unref();
  }

  return {
    promise,
    stop: () => {
      stopped = true;
      terminate();
    },
  };
}
