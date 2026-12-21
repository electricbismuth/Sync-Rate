import Fuse, { type IFuseOptions } from "fuse.js";
import type { GraphNode } from "./types.js";

export interface SearchResult {
  nodeId: string;
  score: number;
}

export interface SearchOptions {
  types?: GraphNode["type"][];
  limit?: number;
}

const FUSE_OPTIONS: IFuseOptions<GraphNode> = {
  keys: [
    { name: "name", weight: 0.4 },
    { name: "tags", weight: 0.3 },
    { name: "summary", weight: 0.2 },
    { name: "languageNotes", weight: 0.1 },
  ],
  threshold: 0.4,
  includeScore: true,
  ignoreLocation: true,
  useExtendedSearch: true,
};

/** Fuzzy search over graph nodes. */
export class SearchEngine {
  private fuse: Fuse<GraphNode>;

  constructor(nodes: GraphNode[]) {
    this.fuse = new Fuse(nodes, FUSE_OPTIONS);
  }

  search(query: string, options?: SearchOptions): SearchResult[] {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const limit = options?.limit ?? 50;
    const extendedQuery = trimmed.split(/\s+/).join(" | ");
    let raw = this.fuse.search(extendedQuery);
    if (options?.types?.length) {
      const allowed = new Set(options.types);
      raw = raw.filter((r) => allowed.has(r.item.type));
    }
    return raw.slice(0, limit).map((r) => ({
      nodeId: r.item.id,
      score: r.score ?? 0,
    }));
  }

  updateNodes(nodes: GraphNode[]): void {
    this.fuse = new Fuse(nodes, FUSE_OPTIONS);
  }
}
