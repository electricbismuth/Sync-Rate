import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { KnowledgeGraph } from "@sync-rate/schema/types";
import { createFolder, createProject, parseTour, saveSnapshot } from "./srProject.js";

describe("project files", () => {
  it("creates folders and project stubs", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "sr-create-"));
    const folder = createFolder(parent, "notes");
    expect(fs.statSync(folder.path).isDirectory()).toBe(true);
    const project = createProject(parent, "demo-app");
    expect(fs.existsSync(path.join(project.path, "README.md"))).toBe(true);
    expect(fs.existsSync(project.dataDir)).toBe(true);
    expect(() => createFolder(parent, "notes")).toThrow(/already exists/);
    expect(() => createProject(parent, "../nope")).toThrow(/folder name/);
  });

  it("copies the maps into a dated snapshot, skipping scratch folders", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sr-snap-"));
    const data = path.join(root, ".sync-rate");
    fs.mkdirSync(path.join(data, "agent-work"), { recursive: true });
    fs.writeFileSync(path.join(data, "code-map.json"), "{}");
    fs.writeFileSync(path.join(data, "changes.json"), "{}");
    fs.writeFileSync(path.join(data, "agent-work", "scratch.json"), "{}");
    const first = saveSnapshot(root, new Date("2026-12-06T17:09:00Z"));
    expect(first.name).toBe("2026-12-06_17-09-00");
    expect(first.files.sort()).toEqual(["changes.json", "code-map.json"]);
    const second = saveSnapshot(root, new Date("2026-12-06T18:00:00Z"));
    expect(second.files).not.toContain(`snapshots/${first.name}/code-map.json`);
    expect(fs.existsSync(path.join(data, "snapshots", first.name, "code-map.json"))).toBe(true);
  });

  it("refuses a project with no maps", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sr-snap-"));
    expect(() => saveSnapshot(root)).toThrow(/no maps/);
  });

  it("keeps tour steps with titles and only known node ids", () => {
    const codeMap = { nodes: [{ id: "file:main.js" }] } as unknown as KnowledgeGraph;
    const steps = parseTour({ tour: [{ title: "Start", description: "Here", nodeIds: ["file:main.js", "file:nope.js"] }, { description: "no title" }] }, codeMap);
    expect(steps).toEqual([{ order: 1, title: "Start", description: "Here", nodeIds: ["file:main.js"] }]);
  });
});
