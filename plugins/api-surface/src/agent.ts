/**
 * Sync Up agent phase for API surface — owned by this plugin, not Sync Rate core.
 */
import { pluginAgentSharedRules, type PluginAgentPromptContext, type PluginAgentNormalizeResult } from "@sync-rate/plugin-sdk";

export function buildApiSurfaceAgentPrompt(ctx: PluginAgentPromptContext): string {
  return `Read ${ctx.digestPath} first (a cheap summary of the static Code Map). Open ${ctx.codeMapPath} or source files only when you need detail.
Project name: ${ctx.projectName}

Task: map the HTTP / RPC API surface this project exposes or consumes.
- Look for route registrations, controllers, handlers, OpenAPI/Swagger, GraphQL schemas, gRPC services, and client call sites.
- List each distinct endpoint the project owns (server) or clearly calls (client) with method + path (or RPC name).
- Skip static asset routes and generated noise when possible.
- Do not invent endpoints. If unsure, omit or mark summary with low confidence wording.
Output shape:
{"version":"1.0.0","kind":"api-surface","projectName":"${ctx.projectName}","summary":"one short paragraph","endpoints":[{"id":"ep:health","method":"GET","path":"/api/health","summary":"what it does","owner":"package or folder"}]}
${pluginAgentSharedRules(ctx.outPath)}`;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function normalizeApiSurfaceDoc(raw: unknown, projectName: string): PluginAgentNormalizeResult {
  if (!raw || typeof raw !== "object") throw new Error("api-surface needs a JSON object");
  const d = raw as Record<string, unknown>;
  const endpoints = Array.isArray(d.endpoints) ? d.endpoints : [];
  const list = endpoints
    .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object")
    .map((e, i) => ({
      id: asString(e.id, `ep:${i}`),
      method: asString(e.method, "GET").toUpperCase() || "GET",
      path: asString(e.path, "/"),
      summary: asString(e.summary),
      ...(typeof e.owner === "string" && e.owner ? { owner: e.owner } : {}),
    }));
  const doc = {
    version: asString(d.version, "1.0.0"),
    kind: "api-surface",
    projectName: asString(d.projectName, projectName),
    summary: asString(d.summary),
    endpoints: list,
  };
  return { doc, message: `${list.length} endpoint${list.length === 1 ? "" : "s"}` };
}
