/**
 * Resolve the folder the agent CLI may treat as its workspace.
 * Optional subfolder must stay inside the open project.
 */
import fs from "node:fs";
import path from "node:path";

function insideRoot(root: string, target: string): boolean {
  const base = path.resolve(root);
  const full = path.resolve(target);
  return full === base || full.startsWith(base + path.sep);
}

/** Normalize a relative workspace folder from settings (empty = whole project). */
export function normalizeWorkspaceFolder(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/\/+$/, "");
}

/**
 * Returns an absolute directory under projectRoot for the agent cwd.
 * Falls back to projectRoot when the subfolder is missing or invalid.
 */
export function resolveAgentWorkspace(projectRoot: string, workspaceFolder?: string): string {
  const root = path.resolve(projectRoot);
  const rel = normalizeWorkspaceFolder(workspaceFolder);
  if (!rel || rel.includes("..") || path.isAbsolute(rel)) return root;
  const target = path.resolve(root, rel);
  if (!insideRoot(root, target)) return root;
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) return root;
  return target;
}
