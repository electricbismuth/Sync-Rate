import { beforeEach, describe, expect, it, vi } from "vitest";
import { projectFolderName, pushRecentProject, readRecentProjects } from "./srRecentProjects";

describe("srRecentProjects", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
    });
  });

  it("keeps the five most recent paths with newest first", () => {
    for (let i = 1; i <= 6; i++) pushRecentProject(`/proj/${i}`);
    expect(readRecentProjects()).toEqual(["/proj/6", "/proj/5", "/proj/4", "/proj/3", "/proj/2"]);
  });

  it("moves a reopened path to the front", () => {
    pushRecentProject("/a");
    pushRecentProject("/b");
    pushRecentProject("/a");
    expect(readRecentProjects()).toEqual(["/a", "/b"]);
  });

  it("reads the folder name", () => {
    expect(projectFolderName("/home/you/Projects/my-app")).toBe("my-app");
  });
});
