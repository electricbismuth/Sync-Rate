import fs from "node:fs";
import path from "node:path";
import duckdb from "duckdb";
import type { GraphEdge, GraphNode, KnowledgeGraph } from "@sync-rate/schema/types";
import { validateGraph } from "@sync-rate/schema/graphSchema";

export type GraphKind =
  | "knowledge"
  | "domain"
  | "architecture"
  | "feature-trace"
  | "ui"
  | "dataflow"
  | "notes"
  | "api-surface"
  | "security-posture"
  | (string & {});

function run(db: duckdb.Database, sql: string, params: unknown[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    const cb = (err: Error | null) => (err ? reject(err) : resolve());
    if (params.length) db.run(sql, ...params, cb);
    else db.run(sql, cb);
  });
}

function all<T>(db: duckdb.Database, sql: string, params: unknown[] = []): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const cb = (err: Error | null, rows: duckdb.TableData) => {
      if (err) reject(err);
      else resolve((rows ?? []) as unknown as T[]);
    };
    if (params.length) db.all(sql, ...params, cb);
    else db.all(sql, cb);
  });
}

/** Persist Sync Rate graphs in DuckDB while keeping JSON files as the interchange format. */
export class GraphStore {
  private db: duckdb.Database;
  readonly dbPath: string;

  private constructor(db: duckdb.Database, dbPath: string) {
    this.db = db;
    this.dbPath = dbPath;
  }

  static async open(dbPath: string): Promise<GraphStore> {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new duckdb.Database(dbPath);
    const store = new GraphStore(db, dbPath);
    await store.migrate();
    return store;
  }

  private async migrate(): Promise<void> {
    await run(this.db, `
      CREATE TABLE IF NOT EXISTS graphs (
        project_id VARCHAR,
        kind VARCHAR,
        version VARCHAR,
        payload JSON,
        updated_at TIMESTAMP DEFAULT current_timestamp,
        PRIMARY KEY (project_id, kind)
      );
    `);
    await run(this.db, `
      CREATE TABLE IF NOT EXISTS nodes (
        project_id VARCHAR,
        kind VARCHAR,
        node_id VARCHAR,
        type VARCHAR,
        name VARCHAR,
        file_path VARCHAR,
        summary VARCHAR,
        tags JSON,
        PRIMARY KEY (project_id, kind, node_id)
      );
    `);
    await run(this.db, `
      CREATE TABLE IF NOT EXISTS edges (
        project_id VARCHAR,
        kind VARCHAR,
        source VARCHAR,
        target VARCHAR,
        type VARCHAR,
        weight DOUBLE
      );
    `);
  }

  async putGraph(projectId: string, kind: GraphKind, graph: KnowledgeGraph | Record<string, unknown>): Promise<void> {
    const payload = JSON.stringify(graph);
    await run(
      this.db,
      `INSERT OR REPLACE INTO graphs (project_id, kind, version, payload, updated_at)
       VALUES (?, ?, ?, ?::JSON, current_timestamp)`,
      [projectId, kind, (graph as KnowledgeGraph).version ?? "1", payload],
    );

    if (kind === "knowledge" || kind === "domain") {
      const validated = validateGraph(graph);
      if (validated.success && validated.data) {
        await this.indexGraph(projectId, kind, validated.data);
      }
    }
  }

  private async indexGraph(projectId: string, kind: GraphKind, graph: KnowledgeGraph): Promise<void> {
    await run(this.db, `DELETE FROM nodes WHERE project_id = ? AND kind = ?`, [projectId, kind]);
    await run(this.db, `DELETE FROM edges WHERE project_id = ? AND kind = ?`, [projectId, kind]);
    for (const node of graph.nodes) {
      await run(
        this.db,
        `INSERT INTO nodes (project_id, kind, node_id, type, name, file_path, summary, tags)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?::JSON)`,
        [projectId, kind, node.id, node.type, node.name, node.filePath ?? null, node.summary, JSON.stringify(node.tags ?? [])],
      );
    }
    for (const edge of graph.edges) {
      await run(
        this.db,
        `INSERT INTO edges (project_id, kind, source, target, type, weight) VALUES (?, ?, ?, ?, ?, ?)`,
        [projectId, kind, edge.source, edge.target, edge.type, edge.weight],
      );
    }
  }

  async getGraph(projectId: string, kind: GraphKind): Promise<KnowledgeGraph | Record<string, unknown> | null> {
    const rows = await all<{ payload: string | KnowledgeGraph }>(
      this.db,
      `SELECT payload FROM graphs WHERE project_id = ? AND kind = ?`,
      [projectId, kind],
    );
    if (!rows.length) return null;
    const payload = rows[0].payload;
    return typeof payload === "string" ? JSON.parse(payload) : payload;
  }

  async queryNodes(projectId: string, kind: GraphKind, type?: string): Promise<GraphNode[]> {
    const sql = type
      ? `SELECT node_id AS id, type, name, file_path AS filePath, summary, tags FROM nodes WHERE project_id = ? AND kind = ? AND type = ?`
      : `SELECT node_id AS id, type, name, file_path AS filePath, summary, tags FROM nodes WHERE project_id = ? AND kind = ?`;
    const params = type ? [projectId, kind, type] : [projectId, kind];
    const rows = await all<GraphNode & { tags?: unknown }>(this.db, sql, params);
    return rows.map((r) => {
      let tags: string[] = [];
      if (Array.isArray(r.tags)) tags = r.tags.map(String);
      else if (typeof r.tags === "string") {
        try { tags = JSON.parse(r.tags); } catch { tags = []; }
      }
      return {
        ...r,
        tags,
        complexity: "simple" as const,
        summary: r.summary ?? "",
        name: r.name ?? "",
      };
    });
  }

  async queryEdges(projectId: string, kind: GraphKind): Promise<GraphEdge[]> {
    const rows = await all<GraphEdge>(
      this.db,
      `SELECT source, target, type, weight FROM edges WHERE project_id = ? AND kind = ?`,
      [projectId, kind],
    );
    return rows.map((e) => ({ ...e, direction: "forward" as const, weight: e.weight ?? 1 }));
  }

  /**
   * Import JSON graph files from a project data directory into DuckDB.
   * Pass `extra` for drop-in plugin data files (file name → graph kind).
   */
  async importDataDir(
    projectId: string,
    dataDir: string,
    extra: Array<{ file: string; kind: string }> = [],
  ): Promise<string[]> {
    const mapping: Array<[string, GraphKind]> = [
      ["code-map.json", "knowledge"],
      ["flows-graph.json", "domain"],
      ["architecture.json", "architecture"],
      ["feature-trace.json", "feature-trace"],
      ["ui-canvas.json", "ui"],
      ["dataflow.json", "dataflow"],
      ["notes.json", "notes"],
      ["api-surface.json", "api-surface"],
      ["security-posture.json", "security-posture"],
      ...extra.map((e) => [e.file, e.kind] as [string, GraphKind]),
    ];
    const loaded: string[] = [];
    const seen = new Set<string>();
    for (const [file, kind] of mapping) {
      const key = `${file}:${kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const full = path.join(dataDir, file);
      if (!fs.existsSync(full)) continue;
      const raw = JSON.parse(fs.readFileSync(full, "utf8"));
      await this.putGraph(projectId, kind, raw);
      loaded.push(kind);
    }
    return loaded;
  }

  close(): void {
    this.db.close();
  }
}
