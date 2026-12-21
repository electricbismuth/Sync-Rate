/**
 * Ask-only chat turns. The agent may read the project, query the Code Map, and
 * must cite graph nodes, source lines, and map queries as chips. It is started
 * with read access.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AgentProviderId } from "./agents.js";
import { runAgent, type AgentRunHandle } from "./srAgentRunner.js";

export interface AskTurn {
  id: string;
  status: "running" | "done" | "failed";
  text: string;
  error?: string;
}

interface LiveTurn extends AskTurn {
  stop: () => void;
}

const turns = new Map<string, LiveTurn>();

function nodeHints(projectRoot: string): string {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(projectRoot, ".sync-rate", "code-map.json"), "utf8")) as {
      nodes?: Array<{ id?: string; name?: string; type?: string; filePath?: string }>;
    };
    return (raw.nodes ?? [])
      .slice(0, 120)
      .map((n) => `${n.id ?? ""}\t${n.type ?? ""}\t${n.name ?? ""}\t${n.filePath ?? ""}`.trim())
      .filter(Boolean)
      .join("\n");
  } catch {
    return "";
  }
}

function buildPrompt(message: string, history: Array<{ role: string; text: string }>, hints: string, projectRoot: string): string {
  const prior = history
    .slice(-6)
    .map((m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${m.text.slice(0, 2000)}`)
    .join("\n");
  const mapPath = path.join(projectRoot, ".sync-rate", "code-map.json");
  return `You are Sync Rate in ask-only mode. Read the project if you need to. Do not edit, create, or delete files, and do not change git history.

You may use the Code Map as a graph query while answering:
1. Read ${mapPath} (and related .sync-rate maps) when you need more than the hint list.
2. Choose the node ids that best answer the question (files, classes, functions, variables, and the edges that connect them).
3. Emit ONE map query chip early in your answer so Sync Rate can show those nodes on the Code Map live:
   [[query:id1,id2,id3|short label]]
   Use exact node ids from the Code Map, comma-separated, no spaces around commas if possible. Prefer 3-40 nodes that matter; include parents (file/class) when a function is included so the map can open.
4. Leave that query chip in the answer so the user can reopen the same Code Map filter later.

When you mention a mapped file or node, cite it as [[node:NODE_ID|short name]].
When you mention source, cite it as [[code:relative/path#LINE|short name]] using a real line number.
Cite only files and ids that exist. Keep the answer short after the query chip.

Known Code Map nodes (id, type, name, file):
${hints || "(none yet — read code-map.json if it exists)"}

${prior ? `Conversation so far:\n${prior}\n` : ""}
Question: ${message}`;
}

export function startAskTurn(input: {
  projectRoot: string;
  /** Agent workspace; defaults to projectRoot. */
  agentCwd?: string;
  provider: AgentProviderId;
  model: string;
  message: string;
  history?: Array<{ role: string; text: string }>;
}): AskTurn {
  const turn: LiveTurn = { id: crypto.randomBytes(6).toString("hex"), status: "running", text: "", stop: () => {} };
  turns.set(turn.id, turn);
  const handle: AgentRunHandle = runAgent({
    provider: input.provider,
    model: input.model,
    cwd: input.agentCwd || input.projectRoot,
    access: "read",
    prompt: buildPrompt(input.message, input.history ?? [], nodeHints(input.projectRoot), input.projectRoot),
    onEvent: (event) => {
      if (event.kind === "text") turn.text += event.text;
    },
  });
  turn.stop = () => handle.stop();
  void handle.promise.then((outcome) => {
    turn.status = outcome.ok || turn.text.trim() ? "done" : "failed";
    if (!outcome.ok) turn.error = outcome.error;
    if (!turn.text && outcome.text) turn.text = outcome.text;
    if (turn.status === "failed" && outcome.stopped) turn.error = "stopped";
  });
  return { id: turn.id, status: turn.status, text: turn.text };
}

export function getAskTurn(id: string): AskTurn | undefined {
  const turn = turns.get(id);
  if (!turn) return undefined;
  return { id: turn.id, status: turn.status, text: turn.text, error: turn.error };
}

export function stopAskTurn(id: string): AskTurn | undefined {
  const turn = turns.get(id);
  if (!turn) return undefined;
  turn.stop();
  return { id: turn.id, status: turn.status, text: turn.text, error: turn.error };
}
