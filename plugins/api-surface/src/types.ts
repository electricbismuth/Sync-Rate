/** API surface document stored as .sync-rate/api-surface.json */
export interface ApiEndpoint {
  id: string;
  method: string;
  path: string;
  summary: string;
  owner?: string;
}

export interface ApiSurfaceDoc {
  version: string;
  kind: "api-surface";
  projectName?: string;
  summary?: string;
  endpoints: ApiEndpoint[];
}

export function emptyApiSurfaceDoc(projectName = "project"): ApiSurfaceDoc {
  return {
    version: "1.0.0",
    kind: "api-surface",
    projectName,
    summary: "",
    endpoints: [],
  };
}

export function newEndpointId(): string {
  return `ep:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function readApiSurfaceDoc(raw: unknown): ApiSurfaceDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const endpoints = Array.isArray(d.endpoints) ? d.endpoints : [];
  return {
    version: String(d.version || "1.0.0"),
    kind: "api-surface",
    projectName: typeof d.projectName === "string" ? d.projectName : undefined,
    summary: typeof d.summary === "string" ? d.summary : undefined,
    endpoints: endpoints
      .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object")
      .map((e, i) => ({
        id: String(e.id || `ep:${i}`),
        method: String(e.method || "GET").toUpperCase(),
        path: String(e.path || "/"),
        summary: String(e.summary || ""),
        ...(typeof e.owner === "string" && e.owner ? { owner: e.owner } : {}),
      })),
  };
}
