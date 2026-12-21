/** Up to five recently opened project folders on the home screen. */
const STORAGE_KEY = "sync-rate.recent-projects";
const MAX = 5;

export function readRecentProjects(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(String).filter(Boolean).slice(0, MAX);
  } catch {
    return [];
  }
}

export function pushRecentProject(path: string): string[] {
  const trimmed = path.trim();
  if (!trimmed) return readRecentProjects();
  const next = [trimmed, ...readRecentProjects().filter((p) => p !== trimmed)].slice(0, MAX);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  return next;
}

export function projectFolderName(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).pop() || path;
}
