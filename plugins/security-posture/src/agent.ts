/**
 * Sync Up agent phase for security posture — owned by this plugin, not Sync Rate core.
 * Design/posture review only; no CVE scans.
 */
import { pluginAgentSharedRules, type PluginAgentPromptContext, type PluginAgentNormalizeResult } from "@sync-rate/plugin-sdk";

export function buildSecurityPostureAgentPrompt(ctx: PluginAgentPromptContext): string {
  return `Read ${ctx.digestPath} first (a cheap summary of the static Code Map). Open ${ctx.codeMapPath} or source files only when you need detail.
Project name: ${ctx.projectName}

Task: describe the security features already built into this project and how they work, plus practical recommendations to improve them.
- Focus on authentication, authorization, session/cookies, CSRF, CORS, input validation, secrets handling, TLS/HTTPS config, rate limiting, sandboxing, permission models, and similar built-in controls.
- For each feature found: name it, explain how it works in this codebase (point at files/folders when you can), and note the area (auth, network, data, …).
- Add recommendations that improve those controls or fill obvious gaps. Keep them actionable and specific to this project.
- Do NOT run CVE / vulnerability database scans. Do NOT list dependency CVEs or advise "npm audit" style findings. This is a design/posture review of built-in features, not a CVE scanner.
Output shape:
{"version":"1.0.0","kind":"security-posture","projectName":"${ctx.projectName}","summary":"one short paragraph","features":[{"id":"sec:auth","name":"…","how":"how it works in this repo","area":"auth","evidence":["path/to/file.ts"]}],"recommendations":[{"id":"rec:1","title":"…","summary":"…","priority":"high"|"medium"|"low"}]}
${pluginAgentSharedRules(ctx.outPath)}`;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function normalizeSecurityPostureDoc(raw: unknown, projectName: string): PluginAgentNormalizeResult {
  if (!raw || typeof raw !== "object") throw new Error("security-posture needs a JSON object");
  const d = raw as Record<string, unknown>;
  const features = Array.isArray(d.features) ? d.features : [];
  const recommendations = Array.isArray(d.recommendations) ? d.recommendations : [];
  const featureList = features
    .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === "object")
    .map((f, i) => ({
      id: asString(f.id, `sec:${i}`),
      name: asString(f.name, "Security feature"),
      how: asString(f.how || f.summary),
      ...(typeof f.area === "string" && f.area ? { area: f.area } : {}),
      ...(Array.isArray(f.evidence) ? { evidence: f.evidence.map(String).filter(Boolean) } : {}),
    }))
    .filter((f) => f.name.trim() && f.how.trim());
  const recList = recommendations
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .map((r, i) => {
      const priority = r.priority === "high" || r.priority === "medium" || r.priority === "low" ? r.priority : "medium";
      return {
        id: asString(r.id, `rec:${i}`),
        title: asString(r.title, "Recommendation"),
        summary: asString(r.summary),
        priority,
      };
    })
    .filter((r) => r.title.trim());

  if (!featureList.length && !recList.length) {
    throw new Error("security-posture needs features and/or recommendations");
  }

  const doc = {
    version: asString(d.version, "1.0.0"),
    kind: "security-posture",
    projectName: asString(d.projectName, projectName),
    summary: asString(d.summary),
    features: featureList,
    recommendations: recList,
  };
  return {
    doc,
    message: `${featureList.length} feature${featureList.length === 1 ? "" : "s"}, ${recList.length} recommendation${recList.length === 1 ? "" : "s"}`,
  };
}
