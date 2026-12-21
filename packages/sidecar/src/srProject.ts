/**
 * Project-level files in `.sync-rate/`: dated backup copies of the maps, and the
 * guided tour written by the "tour" Sync up phase.
 */
import fs from "node:fs";
import path from "node:path";
import type { KnowledgeGraph, TourStep } from "@sync-rate/schema/types";

export const SNAPSHOT_DIR = "snapshots";
export const TOUR_FILE = "tour.json";
/** Folders inside `.sync-rate/` that are scratch space or backups themselves. */
const SKIP_DIRS = new Set([SNAPSHOT_DIR, "agent-work"]);

const FOLDER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function assertSafeFolderName(name: string): string {
  const trimmed = name.trim();
  if (!FOLDER_NAME.test(trimmed) || trimmed === "." || trimmed === "..") {
    throw Object.assign(new Error("use a short folder name with letters, numbers, dots, dashes, or underscores"), { status: 400 });
  }
  return trimmed;
}

/** Create an empty folder under parent. Fails if it already exists. */
export function createFolder(parent: string, name: string): { path: string; name: string } {
  const safe = assertSafeFolderName(name);
  const root = path.resolve(parent);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw Object.assign(new Error("parent folder does not exist"), { status: 400 });
  }
  const full = path.join(root, safe);
  if (fs.existsSync(full)) throw Object.assign(new Error("that folder already exists"), { status: 409 });
  fs.mkdirSync(full, { recursive: false });
  return { path: full, name: safe };
}

/**
 * Create a new project folder with a README and an empty `.sync-rate/` so Sync Rate
 * can open it right away.
 */
export function createProject(parent: string, name: string): { path: string; name: string; dataDir: string } {
  const made = createFolder(parent, name);
  const dataDir = path.join(made.path, ".sync-rate");
  fs.mkdirSync(dataDir, { recursive: true });
  const readme = path.join(made.path, "README.md");
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(readme, `# ${made.name}\n\nCreated with Sync Rate. Press Sync up to scan this folder.\n`);
  }
  return { ...made, dataDir };
}

export interface SnapshotResult {
  name: string;
  dir: string;
  files: string[];
}

export interface TourDoc {
  version: "1.0.0";
  generatedBy: "agent";
  generatedAt: string;
  steps: TourStep[];
}

/** Copy every map file in `.sync-rate/` into `.sync-rate/snapshots/<date-time>/`. */
export function saveSnapshot(projectRoot: string, now = new Date()): SnapshotResult {
  const dataDir = path.join(projectRoot, ".sync-rate");
  if (!fs.existsSync(dataDir)) throw Object.assign(new Error("this project has no maps yet; run Sync up first"), { status: 400 });
  const name = now.toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
  const dir = path.join(dataDir, SNAPSHOT_DIR, name);
  fs.mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  const copy = (from: string, rel: string) => {
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!rel && SKIP_DIRS.has(entry.name)) continue;
        fs.mkdirSync(path.join(dir, relPath), { recursive: true });
        copy(path.join(from, entry.name), relPath);
      } else if (entry.isFile()) {
        fs.copyFileSync(path.join(from, entry.name), path.join(dir, relPath));
        files.push(relPath);
      }
    }
  };
  copy(dataDir, "");
  return { name, dir, files };
}

export function readTour(projectRoot: string): TourDoc | null {
  const file = path.join(projectRoot, ".sync-rate", TOUR_FILE);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<TourDoc>;
    return Array.isArray(raw.steps) ? (raw as TourDoc) : null;
  } catch {
    return null;
  }
}

/** Clean agent tour output: keep steps with a title, and only node ids that exist on the Code Map. */
export function parseTour(raw: unknown, codeMap: KnowledgeGraph): TourStep[] {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(data.tour) ? data.tour : Array.isArray(data.steps) ? data.steps : Array.isArray(raw) ? raw : [];
  const known = new Set(codeMap.nodes.map((n) => n.id));
  const steps: TourStep[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const title = typeof r.title === "string" ? r.title.trim() : "";
    if (!title) continue;
    const nodeIds = Array.isArray(r.nodeIds) ? r.nodeIds.map(String).filter((id) => known.has(id)) : [];
    steps.push({
      order: steps.length + 1,
      title,
      description: typeof r.description === "string" ? r.description.trim() : "",
      nodeIds,
      ...(typeof r.languageLesson === "string" && r.languageLesson.trim() ? { languageLesson: r.languageLesson.trim() } : {}),
    });
  }
  return steps;
}
