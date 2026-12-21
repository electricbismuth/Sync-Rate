import type { KnowledgeGraph as Graph, GraphNode } from "@sync-rate/schema/types";

/** Node types that get their own info pane; everything with a file falls back to that file's pane. */
const OWN_PANE = new Set(["function", "class", "file", "domain", "flow", "step", "module", "component", "service", "endpoint"]);

export function fileNodeOf(graph: Graph | null, filePath: string | undefined): GraphNode | null {
  if (!graph || !filePath) return null;
  return graph.nodes.find((n) => n.type === "file" && (n.id === `file:${filePath}` || n.filePath === filePath)) ?? null;
}

/** The node whose info the side pane shows when `node` is clicked: variables and constants show their file. */
export function paneNodeFor(graph: Graph | null, node: GraphNode): GraphNode {
  if (OWN_PANE.has(node.type)) return node;
  return fileNodeOf(graph, node.filePath) ?? node;
}

/** Innermost function or class that holds `line` in `filePath`, or the file itself. */
export function codeNodeAt(graph: Graph | null, filePath: string | undefined, line?: number, name?: string): GraphNode | null {
  if (!graph) return null;
  const file = filePath?.replace(/^\.\//, "");
  let best: GraphNode | null = null;
  if (file && line != null) {
    for (const n of graph.nodes) {
      if ((n.type !== "function" && n.type !== "class") || n.filePath !== file || !n.lineRange) continue;
      const [start, end] = n.lineRange;
      if (line < start || line > end) continue;
      if (!best || end - start < best.lineRange![1] - best.lineRange![0]) best = n;
    }
  }
  if (!best && name) {
    const want = name.trim();
    const short = want.includes(".") ? want.slice(want.lastIndexOf(".") + 1) : want;
    const matches = graph.nodes.filter((n) =>
      (n.type === "function" || n.type === "class")
      && (n.name === want || n.name === short)
      && (!file || n.filePath === file),
    );
    if (matches.length === 1) best = matches[0];
    else if (matches.length > 1 && line != null) {
      best = matches.reduce((pick, n) => {
        const dist = Math.abs((n.lineRange?.[0] ?? 0) - line);
        const bestDist = Math.abs((pick.lineRange?.[0] ?? 0) - line);
        return dist < bestDist ? n : pick;
      });
    } else if (matches.length > 1) {
      best = matches[0];
    }
  }
  return best ?? (file ? fileNodeOf(graph, file) : null);
}
