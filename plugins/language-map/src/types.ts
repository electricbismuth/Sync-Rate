/** Optional on-disk stub; the Languages tab computes live from graph queries. */
export interface LanguageMapDoc {
  version: string;
  kind: "language-map";
  projectName?: string;
  summary?: string;
}

export function readLanguageMapDoc(raw: unknown): LanguageMapDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  return {
    version: String(d.version || "1.0.0"),
    kind: "language-map",
    projectName: typeof d.projectName === "string" ? d.projectName : undefined,
    summary: typeof d.summary === "string" ? d.summary : undefined,
  };
}

export interface FileNodeRow {
  id?: string;
  type?: string;
  name?: string;
  filePath?: string;
}

export interface LanguageCount {
  language: string;
  files: number;
  share: number;
}

export interface ArchLanguageCell {
  containerId: string;
  containerName: string;
  zoneName: string;
  location: string;
  /** Languages declared on the architecture container (if any). */
  declared: string[];
  /** Languages inferred from Code Map files under this container's location. */
  fromCode: LanguageCount[];
  fileCount: number;
}

export interface LanguageMapSnapshot {
  projectLanguages: string[];
  totals: LanguageCount[];
  totalFiles: number;
  architecture: ArchLanguageCell[];
  architectureMissing: boolean;
  error?: string;
}

const EXT_LANG: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  py: "Python",
  go: "Go",
  rs: "Rust",
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin",
  cs: "C#",
  cpp: "C++",
  cxx: "C++",
  cc: "C++",
  c: "C",
  h: "C/C++ headers",
  hpp: "C++",
  rb: "Ruby",
  php: "PHP",
  swift: "Swift",
  m: "Objective-C",
  scala: "Scala",
  lua: "Lua",
  r: "R",
  sql: "SQL",
  sh: "Shell",
  bash: "Shell",
  zsh: "Shell",
  ps1: "PowerShell",
  vue: "Vue",
  svelte: "Svelte",
  css: "CSS",
  scss: "SCSS",
  less: "Less",
  html: "HTML",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  md: "Markdown",
  graphql: "GraphQL",
  gql: "GraphQL",
  proto: "Protobuf",
};

export function languageFromPath(filePath: string): string | null {
  const base = filePath.split(/[/\\]/).pop() || "";
  const dot = base.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = base.slice(dot + 1).toLowerCase();
  return EXT_LANG[ext] || null;
}

export function countLanguages(paths: string[]): LanguageCount[] {
  const counts = new Map<string, number>();
  for (const p of paths) {
    const lang = languageFromPath(p);
    if (!lang) continue;
    counts.set(lang, (counts.get(lang) || 0) + 1);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
  return [...counts.entries()]
    .map(([language, files]) => ({ language, files, share: files / total }))
    .sort((a, b) => b.files - a.files || a.language.localeCompare(b.language));
}

export function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

/** True if file path is under a container location prefix (folder or exact file). */
export function pathUnderLocation(filePath: string, location: string): boolean {
  const file = normalizePath(filePath);
  const loc = normalizePath(location || "");
  if (!loc || loc === "." || loc === "/") return false;
  return file === loc || file.startsWith(loc + "/");
}
