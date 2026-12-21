import type { AgentPhaseId, ScannerKind } from "./syncRateApi";

/** How the Code Map is built before agent phases. */
export const SCANNER_OPTIONS: Array<{ id: ScannerKind; label: string; hint: string }> = [
  { id: "legacy", label: "Sync Rate scanner", hint: "Built-in scanners (default)" },
  { id: "tree-sitter", label: "Tree-sitter", hint: "Experimental CST scan for JS/TS, Python, Go, Rust, Java, Ruby, C#" },
];

const SCANNER_STORAGE_KEY = "sync-rate-scanner";

export function readStoredScanner(): ScannerKind {
  try {
    const value = localStorage.getItem(SCANNER_STORAGE_KEY);
    if (value === "tree-sitter" || value === "legacy") return value;
  } catch {
    /* ignore */
  }
  return "legacy";
}

export function storeScanner(kind: ScannerKind): void {
  try {
    localStorage.setItem(SCANNER_STORAGE_KEY, kind);
  } catch {
    /* ignore */
  }
}

/** Agent phases the user can tick on Sync up / home screen. Code-first always runs. */
export const AGENT_PHASE_OPTIONS: Array<{ id: AgentPhaseId; label: string; hint: string }> = [
  { id: "flows", label: "Flows", hint: "Domains, user flows, and steps" },
  { id: "feature-trace", label: "Feature Trace", hint: "Features linked to the files that build them" },
  { id: "architecture", label: "Architecture", hint: "Modules, services, layers, and a tour" },
  { id: "ui", label: "UI pages", hint: "Each GUI screen and its layout, for the UI view" },
  { id: "summaries", label: "Summaries", hint: "Plain-language notes on key files" },
  { id: "tour", label: "Guided tour", hint: "A beginner tour of the code (off unless you tick it)" },
];

export const DEFAULT_AGENT_PHASES: AgentPhaseId[] = AGENT_PHASE_OPTIONS.map((p) => p.id).filter((id) => id !== "tour");

export function toggleAgentPhase(current: AgentPhaseId[], id: AgentPhaseId): AgentPhaseId[] {
  return current.includes(id)
    ? current.filter((p) => p !== id)
    : AGENT_PHASE_OPTIONS.map((p) => p.id).filter((p) => p === id || current.includes(p));
}

/** Toggle any Sync Up phase id (agent or plugin) while keeping a stable order. */
export function togglePhaseChoice(current: string[], id: string, order: string[]): string[] {
  const next = current.includes(id) ? current.filter((p) => p !== id) : [...current, id];
  return order.filter((p) => next.includes(p));
}
