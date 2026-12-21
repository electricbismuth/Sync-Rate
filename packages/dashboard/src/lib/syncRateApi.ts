/** Browser client for the Sync Rate sidecar (`/api/*`, proxied by Vite). */
import type { ChangeView, ChangesDoc } from "@sync-rate/schema/changes";
import type { TourStep } from "@sync-rate/schema/types";
import { pushRecentProject } from "./srRecentProjects";

const TOKEN_KEY = "sync-rate-token";
const PROJECT_KEY = "sync-rate-project";

export function readToken(): string {
  if (typeof window === "undefined") return "";
  return (
    sessionStorage.getItem(TOKEN_KEY) ||
    new URLSearchParams(window.location.search).get("token") ||
    import.meta.env.VITE_SYNC_RATE_TOKEN ||
    ""
  );
}

export function writeToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
  const url = new URL(window.location.href);
  url.searchParams.set("token", token);
  window.history.replaceState({}, "", url.toString());
}

export function readOpenProject(): string {
  return sessionStorage.getItem(PROJECT_KEY) ?? "";
}

export function writeOpenProject(path: string): void {
  if (path) {
    sessionStorage.setItem(PROJECT_KEY, path);
    pushRecentProject(path);
  } else {
    sessionStorage.removeItem(PROJECT_KEY);
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = readToken();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("X-Sync-Rate-Token", token);
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${path}${token ? `${sep}token=${encodeURIComponent(token)}` : ""}`, {
    ...init,
    headers,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || res.statusText);
  return body as T;
}

export interface HealthResponse {
  ok: boolean;
  name: string;
  providers: string[];
}

/** Code Map front-end for the code-first step. */
export type ScannerKind = "legacy" | "tree-sitter";

export interface CodeFirstSyncResponse {
  projectId: string;
  dataDir: string;
  notes: string[];
  agentTasks: string[];
  fileCount: number;
  scanner?: ScannerKind;
}

export interface AgentSettings {
  provider: string;
  model: string;
  /** Default Sync up / Build permission (Ask stays read-only). */
  access?: AgentAccess;
  /** Optional project-relative folder for the agent workspace; empty = whole project. */
  workspaceFolder?: string;
  disabledPlugins?: string[];
}

export interface AgentProviderInfo {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  defaultModel: string;
  staticModels: Array<{ id: string; label: string }>;
  installCommand: string;
  docsUrl: string;
  authHint: string;
  binPath: string | null;
  available: boolean;
}

export type SyncPhaseId =
  | "code-first"
  | "flows"
  | "feature-trace"
  | "architecture"
  | "ui"
  | "summaries"
  | "tour"
  | (string & {});
export type AgentPhaseId = Exclude<SyncPhaseId, "code-first">;
export type AgentAccess = "read" | "write" | "full";

export interface SyncPhaseState {
  id: SyncPhaseId;
  label: string;
  status: "pending" | "running" | "done" | "failed" | "skipped";
  startedAt?: string;
  endedAt?: string;
  message?: string;
  tokens?: number;
}

export interface SyncJobInfo {
  id: string;
  projectRoot: string;
  projectId: string;
  dataDir: string;
  provider: string;
  model: string;
  access: AgentAccess;
  scanner: ScannerKind;
  status: "running" | "done" | "failed" | "stopped";
  phases: SyncPhaseState[];
  log: Array<{ at: string; phase: SyncPhaseId; kind: string; text: string }>;
  createdAt: string;
  endedAt?: string;
  error?: string;
  updatedKinds: string[];
}

export interface StartSyncJobInput {
  path: string;
  name?: string;
  provider?: string;
  model?: string;
  access?: AgentAccess;
  phases?: string[];
  scanner?: ScannerKind;
}

export function startSyncJob(input: StartSyncJobInput) {
  return api<SyncJobInfo>("/api/sync/jobs", { method: "POST", body: JSON.stringify(input) });
}

export function fetchSyncJob(id: string) {
  return api<SyncJobInfo>(`/api/sync/jobs/${encodeURIComponent(id)}`);
}

export function listSyncJobs() {
  return api<{ jobs: SyncJobInfo[] }>("/api/sync/jobs");
}

export function stopSyncJob(id: string) {
  return api<SyncJobInfo>(`/api/sync/jobs/${encodeURIComponent(id)}/stop`, { method: "POST" });
}

export function fetchHealth() {
  return api<HealthResponse>("/api/health");
}

export function fetchHelpFeed() {
  return api<{ ok: boolean; feed?: unknown }>("/api/help-feed");
}

export function fetchAgents() {
  return api<{ settings: AgentSettings; providers: AgentProviderInfo[] }>("/api/agents");
}

export function saveAgentSettings(settings: AgentSettings) {
  return api<{ settings: AgentSettings }>("/api/agents/settings", {
    method: "POST",
    body: JSON.stringify(settings),
  });
}

export function runCodeFirstSync(path: string, name?: string) {
  return api<CodeFirstSyncResponse>("/api/sync/code-first", {
    method: "POST",
    body: JSON.stringify({ path, name }),
  });
}

export function fetchGraph(projectId: string, kind = "knowledge") {
  return api<Record<string, unknown>>(`/api/graphs?projectId=${encodeURIComponent(projectId)}&kind=${encodeURIComponent(kind)}`);
}

/** Persist a plugin (or other) graph document to DuckDB and optionally `.sync-rate/<dataFile>`. */
export function putGraphDoc(input: {
  projectId: string;
  kind: string;
  graph: unknown;
  path?: string;
  dataFile?: string;
}) {
  return api<{ ok: boolean; projectId: string; kind: string }>("/api/graphs", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export interface PluginViewInfo {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  primary?: boolean;
  mount: string;
}

export interface PluginHealthInfo {
  id: string;
  name: string;
  version: string;
  status: "ok" | "broken";
  enabled?: boolean;
  error?: string;
  mount?: string;
  viewId?: string;
  graphKind?: string;
  dataFile?: string;
  folder?: string;
  syncPhase?: { id: string; label: string; hint?: string; mode?: "skeleton" | "agent" };
}

export interface PluginSyncPhaseInfo {
  id: string;
  label: string;
  hint?: string;
  mode?: "skeleton" | "agent";
  pluginId: string;
  dataFile: string;
  graphKind: string;
}

export interface PluginsSnapshot {
  plugins: PluginHealthInfo[];
  layouts: unknown[];
  views: PluginViewInfo[];
  nodes: unknown[];
  syncPhases: PluginSyncPhaseInfo[];
}

export function fetchPlugins() {
  return api<PluginsSnapshot>("/api/plugins");
}

export function setPluginEnabled(id: string, enabled: boolean) {
  return api<PluginsSnapshot & { settings: { disabledPlugins: string[] } }>("/api/plugins/enabled", {
    method: "POST",
    body: JSON.stringify({ id, enabled }),
  });
}

export function fetchChanges(path: string) {
  return api<ChangesDoc>(`/api/changes?path=${encodeURIComponent(path)}`);
}

export interface EditMapInput {
  path: string;
  view: ChangeView;
  nodeId: string;
  itemKind?: string;
  field: string;
  value: unknown;
  label?: string;
}

export function editMapItem(input: EditMapInput) {
  return api<ChangesDoc>("/api/changes/edit", { method: "POST", body: JSON.stringify(input) });
}

export interface AddMapInput {
  path: string;
  view: ChangeView;
  itemKind: string;
  parentId?: string;
  item: Record<string, unknown>;
  label?: string;
  note?: string;
}

export function addMapItem(input: AddMapInput) {
  return api<ChangesDoc>("/api/changes/add", { method: "POST", body: JSON.stringify(input) });
}

export interface RemoveMapInput {
  path: string;
  view: ChangeView;
  nodeId: string;
  itemKind?: string;
  label?: string;
  note?: string;
}

export function removeMapItem(input: RemoveMapInput) {
  return api<ChangesDoc>("/api/changes/remove", { method: "POST", body: JSON.stringify(input) });
}

export type ResolveAction = "accept" | "reject" | "discard" | "clear";

export function resolveMapChanges(path: string, ids: string[], action: ResolveAction) {
  return api<ChangesDoc>("/api/changes/resolve", { method: "POST", body: JSON.stringify({ path, ids, action }) });
}

export interface BuildTaskInfo {
  id: string;
  kind: "propose" | "code";
  status: "running" | "done" | "failed" | "stopped";
  text: string;
  log: string[];
  message?: string;
  error?: string;
  changeIds: string[];
  createdAt: string;
  endedAt?: string;
}

export function proposeBuild(input: {
  path: string;
  request: string;
  views: ChangeView[];
  /** plan = deep multi-map blueprint; quick = smaller focused proposal. */
  planMode?: "plan" | "quick";
}) {
  return api<BuildTaskInfo>("/api/build/propose", { method: "POST", body: JSON.stringify(input) });
}

export function buildCode(input: { path: string; ids?: string[]; access?: "write" | "full" }) {
  return api<BuildTaskInfo>("/api/build/code", { method: "POST", body: JSON.stringify(input) });
}

export function fetchBuildTask(id: string) {
  return api<BuildTaskInfo>(`/api/build/tasks/${encodeURIComponent(id)}`);
}

export function stopBuildTask(id: string) {
  return api<BuildTaskInfo>(`/api/build/tasks/${encodeURIComponent(id)}/stop`, { method: "POST" });
}

export function openProject(path: string) {
  return api<{ projectId: string; dataDir: string; graphs: string[] }>("/api/projects/open", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

export interface BrowseEntry {
  name: string;
  path: string;
  hasGraph: boolean;
}

export interface BrowseListing {
  path: string;
  parent: string | null;
  hasGraph: boolean;
  shortcuts: Array<{ label: string; path: string }>;
  entries: BrowseEntry[];
}

export function browseFolders(path?: string, hidden = false) {
  const q = new URLSearchParams();
  if (path) q.set("path", path);
  if (hidden) q.set("hidden", "1");
  return api<BrowseListing>(`/api/browse?${q.toString()}`);
}

export function createFolder(parent: string, name: string) {
  return api<{ path: string; name: string }>("/api/browse/mkdir", {
    method: "POST",
    body: JSON.stringify({ parent, name }),
  });
}

export function createProject(parent: string, name: string) {
  return api<{ path: string; name: string; dataDir: string; projectId: string; graphs: string[] }>("/api/projects/create", {
    method: "POST",
    body: JSON.stringify({ parent, name }),
  });
}

export function fetchSource(root: string, file: string) {
  return api<{ file: string; text: string }>(`/api/source?root=${encodeURIComponent(root)}&file=${encodeURIComponent(file)}`);
}

export function queryGraphNodes(projectId: string, kind: string, nodeType?: string) {
  return api<{ rows: unknown[] }>("/api/query", {
    method: "POST",
    body: JSON.stringify({ projectId, kind, type: "nodes", nodeType }),
  }).then((r) => r.rows);
}

export function queryGraphEdges(projectId: string, kind: string) {
  return api<{ rows: unknown[] }>("/api/query", {
    method: "POST",
    body: JSON.stringify({ projectId, kind, type: "edges" }),
  }).then((r) => r.rows);
}

export interface AskTurnInfo {
  id: string;
  status: "running" | "done" | "failed";
  text: string;
  error?: string;
}

export function startAsk(input: { path: string; message: string; history?: Array<{ role: string; text: string }> }) {
  return api<AskTurnInfo>("/api/ask", { method: "POST", body: JSON.stringify(input) });
}

export function fetchAsk(id: string) {
  return api<AskTurnInfo>(`/api/ask/${encodeURIComponent(id)}`);
}

export function stopAsk(id: string) {
  return api<AskTurnInfo>(`/api/ask/${encodeURIComponent(id)}/stop`, { method: "POST" });
}
export interface SnapshotInfo {
  name: string;
  dir: string;
  files: string[];
}

/** Copy the project's maps into `.sync-rate/snapshots/<date-time>/`. */
export function saveProjectSnapshot(path: string) {
  return api<SnapshotInfo>("/api/projects/snapshot", { method: "POST", body: JSON.stringify({ path }) });
}

/** Guided tour written by the agent (empty when none has been made yet). */
export function fetchTour(path: string) {
  return api<{ steps: TourStep[]; generatedAt?: string }>(`/api/tour?path=${encodeURIComponent(path)}`);
}
