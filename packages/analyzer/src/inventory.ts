import fs from "node:fs";
import path from "node:path";

export interface InventoryItem {
  id: string;
  kind: "ui" | "config" | "physical" | "code";
  label: string;
  filePath: string;
  line?: number;
  needs: Array<"flows" | "feature-trace" | "code-map">;
  devOnly?: boolean;
}

export interface Inventory {
  version: string;
  scannedAt: string;
  items: InventoryItem[];
  counts: { ui: number; config: number; physical: number; code: number };
}

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", "coverage",
  ".sync-rate", "vendor",
]);

const UI_HINT = /\b(button|input|select|textarea|dialog|modal|form|menu|tab|canvas)\b/i;
const CONFIG_HINT = /\.(env|json|ya?ml|toml|ini)$/i;
const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|py|kt|kts|java|cs|c|h|cc|cpp|cxx|hpp|hxx|go|rs|swift|rb|php|lua)$/i;

function walk(dir: string, out: string[], root: string): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".env") continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out, root);
    else out.push(path.relative(root, full).replace(/\\/g, "/"));
  }
}

/** Deterministic product inventory — no agent tokens. */
export function scanProjectInventory(projectRoot: string): Inventory {
  const files: string[] = [];
  walk(projectRoot, files, projectRoot);
  const items: InventoryItem[] = [];
  let n = 0;
  for (const filePath of files) {
    const base = path.basename(filePath);
    const id = `inv:${++n}:${filePath}`;
    if (CONFIG_HINT.test(base) || /^(package\.json|tsconfig|Cargo\.toml|pyproject\.toml|go\.mod)$/i.test(base)) {
      items.push({ id, kind: "config", label: base, filePath, needs: ["code-map"] });
      continue;
    }
    if (!CODE_EXT.test(filePath)) continue;
    let text = "";
    try {
      text = fs.readFileSync(path.join(projectRoot, filePath), "utf8").slice(0, 80_000);
    } catch {
      continue;
    }
    if (UI_HINT.test(text) || /\.(tsx|jsx|vue|svelte)$/.test(filePath)) {
      items.push({ id, kind: "ui", label: base, filePath, needs: ["flows", "feature-trace", "code-map"] });
    } else {
      items.push({ id, kind: "code", label: base, filePath, needs: ["code-map"] });
    }
  }
  const counts = {
    ui: items.filter((i) => i.kind === "ui").length,
    config: items.filter((i) => i.kind === "config").length,
    physical: items.filter((i) => i.kind === "physical").length,
    code: items.filter((i) => i.kind === "code").length,
  };
  return { version: "1", scannedAt: new Date().toISOString(), items, counts };
}
