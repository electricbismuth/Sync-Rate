import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { runCodeFirstSync } from "@sync-rate/analyzer";
import { GraphStore, type GraphKind } from "@sync-rate/graph-store";
import { createPluginRegistry } from "@sync-rate/plugin-sdk";
import { buildPluginContext } from "./srPluginContext.js";
import {
  AGENT_PROVIDERS,
  AGENT_PROVIDER_IDS,
  DEFAULT_AGENT_SETTINGS,
  DEFAULT_DISABLED_BUNDLED_PLUGINS,
  isAgentAccessSetting,
  isAgentProviderId,
  type AgentProviderId,
} from "./agents.js";
import { resolveAgentBinary, type AgentAccess } from "./srAgentRunner.js";
import { normalizeWorkspaceFolder, resolveAgentWorkspace } from "./srAgentWorkspace.js";
import { SyncJobManager } from "./srSyncJobs.js";
import { isAgentPhaseId } from "./srSyncPhases.js";
import { getAskTurn, startAskTurn, stopAskTurn } from "./srAskTurns.js";
import { isChangeView, type ChangeView } from "@sync-rate/schema/changes";
import { addMap, editMap, loadChanges, reapplyChanges, removeMap, resolveChanges, type ResolveAction } from "./srChanges.js";
import { BuildTaskManager } from "./srBuildTasks.js";
import { uiCanvasPlugin } from "./srUiPlugin.js";
import { loadDropInPlugins } from "./srPluginLoader.js";
import { createFolder, createProject, readTour, saveSnapshot } from "./srProject.js";

export interface SidecarOptions {
  host?: string;
  port?: number;
  token?: string;
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = status === 204 ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Sync-Rate-Token",
    "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  });
  res.end(payload);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function tokenFrom(req: http.IncomingMessage, url: URL): string {
  return (
    url.searchParams.get("token") ||
    req.headers["x-sync-rate-token"]?.toString() ||
    (req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : "") ||
    ""
  );
}

function projectIdFor(projectRoot: string): string {
  return crypto.createHash("sha1").update(projectRoot).digest("hex").slice(0, 12);
}

function insideRoot(root: string, target: string): boolean {
  const base = path.resolve(root);
  const full = path.resolve(target);
  return full === base || full.startsWith(base + path.sep);
}

function resolveDataDir(projectRoot: string): string {
  const preferred = path.join(projectRoot, ".sync-rate");
  if (fs.existsSync(preferred)) return preferred;
  fs.mkdirSync(preferred, { recursive: true });
  return preferred;
}

interface AppSettings {
  provider: AgentProviderId;
  model: string;
  /** Default agent permission for Sync up / Build. */
  access: AgentAccess;
  /** Optional project-relative folder; empty = whole project. */
  workspaceFolder: string;
  /** Plugin ids the user turned off in Settings → Plugins. */
  disabledPlugins: string[];
}

async function loadSettings(): Promise<AppSettings> {
  const file = path.join(os.homedir(), ".config", "sync-rate", "agent-settings.json");
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const provider = isAgentProviderId(raw.provider) ? raw.provider : DEFAULT_AGENT_SETTINGS.provider;
    const model = typeof raw.model === "string" ? raw.model : DEFAULT_AGENT_SETTINGS.model;
    const access: AgentAccess = isAgentAccessSetting(raw.access) ? raw.access : DEFAULT_AGENT_SETTINGS.access;
    const workspaceFolder = normalizeWorkspaceFolder(raw.workspaceFolder);
    const disabledPlugins = Array.isArray(raw.disabledPlugins)
      ? raw.disabledPlugins.map(String).filter(Boolean)
      : [...DEFAULT_DISABLED_BUNDLED_PLUGINS];
    return { provider, model, access, workspaceFolder, disabledPlugins };
  } catch {
    return {
      ...DEFAULT_AGENT_SETTINGS,
      disabledPlugins: [...DEFAULT_DISABLED_BUNDLED_PLUGINS],
    };
  }
}

async function saveSettings(settings: AppSettings): Promise<void> {
  const dir = path.join(os.homedir(), ".config", "sync-rate");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "agent-settings.json"), `${JSON.stringify(settings, null, 2)}\n`);
}

function configDir(): string {
  return path.join(os.homedir(), ".config", "sync-rate");
}

/** Prefer env/opt token; otherwise reuse the saved file so tsx watch restarts do not lock you out. */
function resolveAccessToken(explicit?: string): string {
  const fromEnv = (explicit ?? process.env.SYNC_RATE_ACCESS_TOKEN ?? "").trim();
  if (fromEnv) return fromEnv;
  const file = path.join(configDir(), "access-token");
  try {
    const saved = fs.readFileSync(file, "utf8").trim();
    if (saved) return saved;
  } catch {
    /* first run */
  }
  const token = crypto.randomBytes(16).toString("hex");
  fs.mkdirSync(configDir(), { recursive: true });
  fs.writeFileSync(file, `${token}\n`, { mode: 0o600 });
  return token;
}

export async function startSidecar(opts: SidecarOptions = {}): Promise<{ server: http.Server; url: string; token: string }> {
  const host = opts.host ?? "127.0.0.1";
  const port = opts.port ?? 8787;
  const token = resolveAccessToken(opts.token);
  const storePath = path.join(configDir(), "graphs.duckdb");
  const store = await GraphStore.open(storePath);
  const plugins = createPluginRegistry();
  plugins.register(uiCanvasPlugin, {
    mount: "ui-canvas",
    viewId: "ui",
    graphKind: "ui",
    dataFile: "ui-canvas.json",
    enabled: true,
  });
  await loadDropInPlugins(plugins);
  {
    const settings = await loadSettings();
    plugins.applyEnabledFlags(settings.disabledPlugins);
  }
  const pluginDataFiles = () => plugins.dataFileMappings();
  const jobs = new SyncJobManager(store);
  const builds = new BuildTaskManager(store);

  const projectFrom = (raw: unknown): string | null => {
    const projectRoot = path.resolve(String(raw || ""));
    return raw && fs.existsSync(projectRoot) && fs.statSync(projectRoot).isDirectory() ? projectRoot : null;
  };
  const sendError = (res: http.ServerResponse, err: unknown) => {
    const e = err as Error & { status?: number; taskId?: string };
    return json(res, e.status ?? 500, { error: e.message, taskId: e.taskId });
  };

  const server = http.createServer(async (req, res) => {
    if (!req.url) return json(res, 400, { error: "missing url" });
    if (req.method === "OPTIONS") return json(res, 204, {});

    const url = new URL(req.url, `http://${host}:${port}`);
    if (tokenFrom(req, url) !== token && url.pathname !== "/api/health") {
      return json(res, 401, { error: "unauthorized" });
    }

    try {
      if (url.pathname === "/api/health") {
        return json(res, 200, { ok: true, name: "Sync Rate sidecar", providers: AGENT_PROVIDER_IDS });
      }

      if (url.pathname === "/api/help-feed" && req.method === "GET") {
        const feedUrl = "https://electricbismuth.com/feed/syncrate.json";
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          const remote = await fetch(feedUrl, {
            signal: ctrl.signal,
            headers: { Accept: "application/json" },
          });
          const text = await remote.text();
          if (!remote.ok) return json(res, 200, { ok: false });
          const parsed = JSON.parse(text) as unknown;
          if (!parsed || typeof parsed !== "object") return json(res, 200, { ok: false });
          return json(res, 200, { ok: true, feed: parsed });
        } catch {
          return json(res, 200, { ok: false });
        } finally {
          clearTimeout(timer);
        }
      }

      if (url.pathname === "/api/agents" && req.method === "GET") {
        const settings = await loadSettings();
        return json(res, 200, {
          settings,
          providers: AGENT_PROVIDER_IDS.map((id) => ({
            id,
            label: AGENT_PROVIDERS[id].label,
            shortLabel: AGENT_PROVIDERS[id].shortLabel,
            description: AGENT_PROVIDERS[id].description,
            defaultModel: AGENT_PROVIDERS[id].defaultModel,
            staticModels: AGENT_PROVIDERS[id].staticModels,
            installCommand: AGENT_PROVIDERS[id].installCommand,
            docsUrl: AGENT_PROVIDERS[id].docsUrl,
            authHint: AGENT_PROVIDERS[id].authHint,
            binPath: resolveAgentBinary(id),
            available: resolveAgentBinary(id) !== null,
          })),
        });
      }

      if (url.pathname === "/api/agents/settings" && req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        if (!isAgentProviderId(body.provider)) return json(res, 400, { error: "invalid provider" });
        const current = await loadSettings();
        const settings: AppSettings = {
          provider: body.provider as AgentProviderId,
          model: String(body.model || "default"),
          access: isAgentAccessSetting(body.access) ? body.access : current.access,
          workspaceFolder: body.workspaceFolder !== undefined ? normalizeWorkspaceFolder(body.workspaceFolder) : current.workspaceFolder,
          disabledPlugins: Array.isArray(body.disabledPlugins)
            ? body.disabledPlugins.map(String).filter(Boolean)
            : current.disabledPlugins,
        };
        await saveSettings(settings);
        plugins.applyEnabledFlags(settings.disabledPlugins);
        return json(res, 200, { settings });
      }

      if (url.pathname === "/api/sync/code-first" && req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        const projectRoot = path.resolve(String(body.path || ""));
        if (!projectRoot || !fs.existsSync(projectRoot)) return json(res, 400, { error: "invalid path" });
        const scanner = body.scanner === "tree-sitter" ? "tree-sitter" as const : body.scanner === "legacy" ? "legacy" as const : undefined;
        const result = runCodeFirstSync({ projectRoot, projectName: body.name, scanner });
        const projectId = projectIdFor(projectRoot);
        await store.importDataDir(projectId, result.dataDir, pluginDataFiles());
        await reapplyChanges(store, projectId, projectRoot, ["code-map"]);
        return json(res, 200, {
          projectId,
          dataDir: result.dataDir,
          notes: result.notes,
          agentTasks: result.agentTasks,
          fileCount: result.knowledgeGraph.nodes.length,
          scanner: result.scanner,
        });
      }

      if (url.pathname === "/api/sync/jobs" && req.method === "GET") {
        return json(res, 200, { jobs: jobs.list() });
      }

      if (url.pathname === "/api/sync/jobs" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = path.resolve(String(body.path || ""));
        if (!body.path || !fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) {
          return json(res, 400, { error: "invalid project path" });
        }
        const settings = await loadSettings();
        const provider = isAgentProviderId(body.provider) ? body.provider : settings.provider;
        const model = typeof body.model === "string" && body.model ? body.model : settings.model;
        const access: AgentAccess =
          body.access === "read" || body.access === "write" || body.access === "full" ? body.access : settings.access;
        const pluginPhases = plugins.syncPhaseCatalog();
        const pluginPhaseIds = new Set(pluginPhases.map((p) => p.id));
        const phases = Array.isArray(body.phases)
          ? body.phases.map(String).filter((id: string) => isAgentPhaseId(id) || pluginPhaseIds.has(id))
          : undefined;
        const scanner = body.scanner === "tree-sitter" ? "tree-sitter" as const : body.scanner === "legacy" ? "legacy" as const : undefined;
        try {
          const job = jobs.start({
            projectRoot,
            projectId: projectIdFor(projectRoot),
            projectName: typeof body.name === "string" ? body.name : undefined,
            provider,
            model,
            access,
            agentCwd: resolveAgentWorkspace(projectRoot, settings.workspaceFolder),
            phases,
            pluginPhases,
            scanner,
          });
          return json(res, 202, job);
        } catch (err) {
          const e = err as Error & { status?: number; jobId?: string };
          return json(res, e.status ?? 500, { error: e.message, jobId: e.jobId });
        }
      }

      const jobMatch = url.pathname.match(/^\/api\/sync\/jobs\/([a-f0-9]+)(\/stop)?$/);
      if (jobMatch) {
        const [, id, stop] = jobMatch;
        if (stop && req.method === "POST") {
          const job = jobs.stop(id);
          return job ? json(res, 200, job) : json(res, 404, { error: "job not found" });
        }
        if (!stop && req.method === "GET") {
          const job = jobs.get(id);
          return job ? json(res, 200, job) : json(res, 404, { error: "job not found" });
        }
      }

      if (url.pathname === "/api/projects/open" && req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        const projectRoot = path.resolve(String(body.path || ""));
        if (!projectRoot || !fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) {
          return json(res, 400, { error: "invalid project path" });
        }
        const dataDir = resolveDataDir(projectRoot);
        const projectId = projectIdFor(projectRoot);
        const graphs = await store.importDataDir(projectId, dataDir, pluginDataFiles());
        return json(res, 200, { projectId, dataDir, graphs });
      }

      if (url.pathname === "/api/projects/snapshot" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = projectFrom(body.path);
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        try {
          return json(res, 200, saveSnapshot(projectRoot));
        } catch (err) {
          return sendError(res, err);
        }
      }

      if (url.pathname === "/api/tour" && req.method === "GET") {
        const projectRoot = projectFrom(url.searchParams.get("path"));
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        return json(res, 200, readTour(projectRoot) ?? { steps: [] });
      }

      if (url.pathname === "/api/graphs" && req.method === "GET") {
        const projectId = url.searchParams.get("projectId") || "";
        const kind = (url.searchParams.get("kind") || "knowledge") as GraphKind;
        const graph = await store.getGraph(projectId, kind);
        if (!graph) return json(res, 404, { error: "graph not found" });
        return json(res, 200, graph);
      }

      if (url.pathname === "/api/graphs" && req.method === "PUT") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectId = String(body.projectId || "").trim();
        const kind = String(body.kind || "").trim();
        const graph = body.graph;
        if (!projectId || !kind || !graph || typeof graph !== "object") {
          return json(res, 400, { error: "projectId, kind, and graph object required" });
        }
        await store.putGraph(projectId, kind as GraphKind, graph as Record<string, unknown>);
        const projectRoot = typeof body.path === "string" && body.path ? path.resolve(body.path) : null;
        if (projectRoot && fs.existsSync(projectRoot) && fs.statSync(projectRoot).isDirectory()) {
          const mapping = plugins.dataFileMappings().find((m) => m.kind === kind);
          const dataFile =
            (typeof body.dataFile === "string" && body.dataFile.trim()) ||
            mapping?.file ||
            `${kind}.json`;
          const dataDir = resolveDataDir(projectRoot);
          const target = path.join(dataDir, dataFile);
          if (insideRoot(dataDir, target)) {
            fs.writeFileSync(target, `${JSON.stringify(graph, null, 2)}\n`, "utf8");
          }
        }
        return json(res, 200, { ok: true, projectId, kind });
      }

      if (url.pathname === "/api/browse" && req.method === "GET") {
        const rawPath = url.searchParams.get("path") || os.homedir();
        const requested = rawPath === "~" || rawPath.startsWith("~/") ? path.join(os.homedir(), rawPath.slice(2)) : rawPath;
        const dir = path.resolve(requested);
        if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return json(res, 400, { error: "not a folder" });
        const showHidden = url.searchParams.get("hidden") === "1";
        const entries = fs.readdirSync(dir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && (showHidden || !entry.name.startsWith(".")))
          .map((entry) => {
            const full = path.join(dir, entry.name);
            return { name: entry.name, path: full, hasGraph: fs.existsSync(path.join(full, ".sync-rate")) };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        const shortcuts = [os.homedir(), path.join(os.homedir(), "Documents", "Projects")]
          .filter((p) => fs.existsSync(p))
          .map((p) => ({ label: path.basename(p) || p, path: p }));
        return json(res, 200, {
          path: dir,
          parent: path.dirname(dir) === dir ? null : path.dirname(dir),
          hasGraph: fs.existsSync(path.join(dir, ".sync-rate")),
          shortcuts,
          entries,
        });
      }

      if (url.pathname === "/api/browse/mkdir" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const parent = path.resolve(String(body.parent || body.path || ""));
        try {
          return json(res, 200, createFolder(parent, String(body.name || "")));
        } catch (err) {
          return sendError(res, err);
        }
      }

      if (url.pathname === "/api/projects/create" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const parent = path.resolve(String(body.parent || body.path || ""));
        try {
          const made = createProject(parent, String(body.name || ""));
          const projectId = projectIdFor(made.path);
          const graphs = await store.importDataDir(projectId, made.dataDir, pluginDataFiles());
          return json(res, 200, { ...made, projectId, graphs });
        } catch (err) {
          return sendError(res, err);
        }
      }

      if (url.pathname === "/api/source" && req.method === "GET") {
        const root = path.resolve(String(url.searchParams.get("root") || ""));
        const rel = String(url.searchParams.get("file") || "").replace(/\\/g, "/");
        if (!root || !rel || rel.includes("\0") || path.isAbsolute(rel)) return json(res, 400, { error: "invalid file" });
        const full = path.resolve(root, rel);
        if (!insideRoot(root, full) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
          return json(res, 404, { error: "file not found" });
        }
        const stat = fs.statSync(full);
        if (stat.size > 500_000) return json(res, 413, { error: "file is too large to preview" });
        return json(res, 200, { file: rel, text: fs.readFileSync(full, "utf8") });
      }

      if (url.pathname === "/api/ask" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = path.resolve(String(body.path || ""));
        if (!body.path || !fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) {
          return json(res, 400, { error: "invalid project path" });
        }
        const message = String(body.message || "").trim();
        if (!message) return json(res, 400, { error: "message is required" });
        const settings = await loadSettings();
        const provider = isAgentProviderId(body.provider) ? body.provider : settings.provider;
        const model = typeof body.model === "string" && body.model ? body.model : settings.model;
        const history = Array.isArray(body.history)
          ? body.history
              .filter((m: unknown) => m && typeof m === "object")
              .map((m: { role?: string; text?: string }) => ({ role: String(m.role || "user"), text: String(m.text || "") }))
              .slice(-6)
          : [];
        if (!resolveAgentBinary(provider)) return json(res, 400, { error: `${provider} is not installed` });
        return json(
          res,
          202,
          startAskTurn({
            projectRoot,
            agentCwd: resolveAgentWorkspace(projectRoot, settings.workspaceFolder),
            provider,
            model,
            message,
            history,
          }),
        );
      }

      const askMatch = url.pathname.match(/^\/api\/ask\/([a-f0-9]+)(\/stop)?$/);
      if (askMatch) {
        const [, id, stop] = askMatch;
        const turn = stop && req.method === "POST" ? stopAskTurn(id) : req.method === "GET" ? getAskTurn(id) : undefined;
        return turn ? json(res, 200, turn) : json(res, 404, { error: "ask turn not found" });
      }

      if (url.pathname === "/api/changes" && req.method === "GET") {
        const projectRoot = projectFrom(url.searchParams.get("path"));
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        return json(res, 200, loadChanges(projectRoot));
      }

      if (url.pathname === "/api/changes/edit" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = projectFrom(body.path);
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        if (!isChangeView(body.view) || !body.nodeId || !body.field) return json(res, 400, { error: "view, nodeId and field are required" });
        try {
          const doc = await editMap(store, projectIdFor(projectRoot), projectRoot, {
            view: body.view,
            nodeId: String(body.nodeId),
            itemKind: typeof body.itemKind === "string" ? body.itemKind : undefined,
            field: String(body.field),
            value: body.value,
            label: typeof body.label === "string" ? body.label : undefined,
          });
          return json(res, 200, doc);
        } catch (err) {
          return sendError(res, err);
        }
      }

      if (url.pathname === "/api/changes/add" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = projectFrom(body.path);
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        if (!isChangeView(body.view) || typeof body.itemKind !== "string" || !body.item || typeof body.item !== "object") {
          return json(res, 400, { error: "view, itemKind, and item object are required" });
        }
        try {
          const doc = await addMap(store, projectIdFor(projectRoot), projectRoot, {
            view: body.view,
            itemKind: body.itemKind,
            parentId: typeof body.parentId === "string" ? body.parentId : undefined,
            item: body.item as Record<string, unknown>,
            label: typeof body.label === "string" ? body.label : undefined,
            note: typeof body.note === "string" ? body.note : undefined,
          });
          return json(res, 200, doc);
        } catch (err) {
          return sendError(res, err);
        }
      }

      if (url.pathname === "/api/changes/remove" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = projectFrom(body.path);
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        if (!isChangeView(body.view) || !body.nodeId) return json(res, 400, { error: "view and nodeId are required" });
        try {
          const doc = await removeMap(store, projectIdFor(projectRoot), projectRoot, {
            view: body.view,
            nodeId: String(body.nodeId),
            itemKind: typeof body.itemKind === "string" ? body.itemKind : undefined,
            label: typeof body.label === "string" ? body.label : undefined,
            note: typeof body.note === "string" ? body.note : undefined,
          });
          return json(res, 200, doc);
        } catch (err) {
          return sendError(res, err);
        }
      }

      if (url.pathname === "/api/changes/resolve" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = projectFrom(body.path);
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        const actions: ResolveAction[] = ["accept", "reject", "discard", "clear", "built"];
        if (!actions.includes(body.action)) return json(res, 400, { error: "invalid action" });
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        return json(res, 200, await resolveChanges(store, projectIdFor(projectRoot), projectRoot, ids, body.action));
      }

      if ((url.pathname === "/api/build/propose" || url.pathname === "/api/build/code") && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const projectRoot = projectFrom(body.path);
        if (!projectRoot) return json(res, 400, { error: "invalid project path" });
        const settings = await loadSettings();
        const base = {
          projectRoot,
          agentCwd: resolveAgentWorkspace(projectRoot, settings.workspaceFolder),
          projectId: projectIdFor(projectRoot),
          provider: isAgentProviderId(body.provider) ? body.provider : settings.provider,
          model: typeof body.model === "string" && body.model ? body.model : settings.model,
        };
        try {
          if (url.pathname === "/api/build/propose") {
            const request = String(body.request || "").trim();
            if (!request) return json(res, 400, { error: "describe the change you want" });
            const views: ChangeView[] = Array.isArray(body.views) ? body.views.filter(isChangeView) : [];
            const planMode = body.planMode === "quick" ? "quick" : "plan";
            return json(
              res,
              202,
              builds.propose({
                ...base,
                request,
                planMode,
                views: views.length ? views : ["code-map", "flows", "architecture", "feature-trace", "ui"],
              }),
            );
          }
          const access: AgentAccess =
            body.access === "full" || body.access === "write"
              ? body.access
              : settings.access === "read"
                ? "write"
                : settings.access;
          const ids = Array.isArray(body.ids) ? body.ids.map(String) : undefined;
          return json(res, 202, builds.build({ ...base, ids, access }));
        } catch (err) {
          return sendError(res, err);
        }
      }

      const buildMatch = url.pathname.match(/^\/api\/build\/tasks\/([a-f0-9]+)(\/stop)?$/);
      if (buildMatch) {
        const [, id, stop] = buildMatch;
        const task = stop && req.method === "POST" ? builds.stop(id) : req.method === "GET" ? builds.get(id) : undefined;
        return task ? json(res, 200, task) : json(res, 404, { error: "build task not found" });
      }

      if (url.pathname === "/api/plugins" && req.method === "GET") {
        const projectRoot = url.searchParams.get("path") ? projectFrom(url.searchParams.get("path")) : null;
        const ctx = buildPluginContext({
          projectRoot: projectRoot || "",
          projectId: projectRoot ? projectIdFor(projectRoot) : undefined,
          store,
        });
        return json(res, 200, await plugins.snapshot(ctx));
      }

      if (url.pathname === "/api/plugins/enabled" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const id = String(body.id || "").trim();
        if (!id) return json(res, 400, { error: "plugin id required" });
        const enabled = body.enabled !== false;
        const current = await loadSettings();
        const disabled = new Set(current.disabledPlugins);
        if (enabled) disabled.delete(id);
        else disabled.add(id);
        const settings: AppSettings = { ...current, disabledPlugins: [...disabled].sort() };
        await saveSettings(settings);
        plugins.applyEnabledFlags(settings.disabledPlugins);
        const projectRoot = typeof body.path === "string" && body.path ? projectFrom(body.path) : null;
        const ctx = buildPluginContext({
          projectRoot: projectRoot || "",
          projectId: projectRoot ? projectIdFor(projectRoot) : undefined,
          store,
        });
        return json(res, 200, { settings, ...(await plugins.snapshot(ctx)) });
      }

      if (url.pathname === "/api/query" && req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        const projectId = String(body.projectId || "");
        const kind = (body.kind || "knowledge") as GraphKind;
        if (body.type === "nodes") return json(res, 200, { rows: await store.queryNodes(projectId, kind, body.nodeType) });
        if (body.type === "edges") return json(res, 200, { rows: await store.queryEdges(projectId, kind) });
        return json(res, 400, { error: "unsupported query" });
      }

      return json(res, 404, { error: "not found" });
    } catch (err) {
      return json(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  const url = `http://${host}:${port}`;
  console.log("Sync Rate sidecar");
  console.log(`API: ${url}`);
  console.log(`Token: ${token}`);
  console.log(`DuckDB: ${storePath}`);
  return { server, url, token };
}
