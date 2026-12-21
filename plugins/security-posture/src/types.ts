/** Security posture document stored as .sync-rate/security-posture.json */
export type RecommendationPriority = "high" | "medium" | "low";

export interface SecurityFeature {
  id: string;
  name: string;
  /** How the feature works in this codebase. */
  how: string;
  area?: string;
  evidence?: string[];
}

export interface SecurityRecommendation {
  id: string;
  title: string;
  summary: string;
  priority?: RecommendationPriority;
}

export interface SecurityPostureDoc {
  version: string;
  kind: "security-posture";
  projectName?: string;
  summary?: string;
  features: SecurityFeature[];
  recommendations: SecurityRecommendation[];
}

export function emptySecurityPostureDoc(projectName = "project"): SecurityPostureDoc {
  return {
    version: "1.0.0",
    kind: "security-posture",
    projectName,
    summary: "",
    features: [],
    recommendations: [],
  };
}

function asPriority(value: unknown): RecommendationPriority {
  return value === "high" || value === "medium" || value === "low" ? value : "medium";
}

export function readSecurityPostureDoc(raw: unknown): SecurityPostureDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const featuresRaw = Array.isArray(d.features) ? d.features : [];
  const recommendationsRaw = Array.isArray(d.recommendations) ? d.recommendations : [];

  // Older starter files used findings[]; map them into recommendations for display.
  const legacyFindings = Array.isArray(d.findings) ? d.findings : [];
  const fromLegacy = legacyFindings
    .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === "object")
    .map((f, i) => ({
      id: String(f.id || `rec-legacy:${i}`),
      title: String(f.title || "Finding"),
      summary: String(f.summary || ""),
      priority: "medium" as RecommendationPriority,
    }));

  return {
    version: String(d.version || "1.0.0"),
    kind: "security-posture",
    projectName: typeof d.projectName === "string" ? d.projectName : undefined,
    summary: typeof d.summary === "string" ? d.summary : undefined,
    features: featuresRaw
      .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === "object")
      .map((f, i) => ({
        id: String(f.id || `sec:${i}`),
        name: String(f.name || "Security feature"),
        how: String(f.how || f.summary || ""),
        ...(typeof f.area === "string" && f.area ? { area: f.area } : {}),
        ...(Array.isArray(f.evidence) ? { evidence: f.evidence.map(String).filter(Boolean) } : {}),
      })),
    recommendations: [
      ...recommendationsRaw
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
        .map((r, i) => ({
          id: String(r.id || `rec:${i}`),
          title: String(r.title || "Recommendation"),
          summary: String(r.summary || ""),
          priority: asPriority(r.priority),
        })),
      ...fromLegacy,
    ],
  };
}
