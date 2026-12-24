import { describe, expect, it } from "vitest";
import { announcementIsFresh, hasHelpNotice, isNewerVersion, parseHelpFeed } from "./srHelpFeed";

describe("parseHelpFeed", () => {
  it("reads Electric Bismuth feed schema", () => {
    const feed = parseHelpFeed(
      {
        schemaVersion: 1,
        updatedAt: "2026-12-16T00:00:00Z",
        latest: {
          version: "0.2.0",
          downloadUrl: "https://electricbismuth.com/projects/sync-rate/#download",
        },
        announcement: {
          id: "example-welcome",
          active: true,
          message: "Welcome to Sync Rate.",
          link: "https://electricbismuth.com/projects/sync-rate/",
          linkLabel: "View Sync Rate",
          postedAt: "2026-12-15T21:52:00-05:00",
          startAt: "2026-01-01T00:00:00Z",
          endAt: "2027-06-01T00:00:00Z",
        },
      },
      Date.parse("2026-12-16T12:00:00Z"),
    );
    expect(feed?.version).toBe("0.2.0");
    expect(feed?.downloadUrl).toContain("sync-rate");
    expect(feed?.announcement?.text).toBe("Welcome to Sync Rate.");
    expect(feed?.announcement?.linkLabel).toBe("View Sync Rate");
    expect(feed?.announcement?.timestamp).toBe(Date.parse("2026-12-15T21:52:00-05:00"));
  });

  it("skips inactive or expired announcements", () => {
    const feed = parseHelpFeed(
      {
        latest: { version: "0.2.0" },
        announcement: {
          id: "old",
          active: true,
          message: "Expired",
          postedAt: "2025-01-01T00:00:00Z",
          endAt: "2025-06-01T00:00:00Z",
        },
      },
      Date.parse("2026-12-16T12:00:00Z"),
    );
    expect(feed?.version).toBe("0.2.0");
    expect(feed?.announcement).toBeUndefined();
  });

  it("rejects non-objects", () => {
    expect(parseHelpFeed("<html>parked</html>")).toBeNull();
    expect(parseHelpFeed(null)).toBeNull();
  });
});

describe("help notices", () => {
  it("flags a newer remote version", () => {
    expect(isNewerVersion("0.2.0", "0.1.0")).toBe(true);
    expect(isNewerVersion("0.1.0", "0.1.0")).toBe(false);
    expect(isNewerVersion("0.1.0", "0.1.1")).toBe(false);
    expect(hasHelpNotice({ version: "0.2.0" }, {}, "0.1.0")).toBe(true);
    expect(hasHelpNotice({ version: "0.2.0" }, { version: "0.2.0" }, "0.1.0")).toBe(false);
  });

  it("treats a later announcement timestamp as fresh", () => {
    const announcement = { id: "a2", text: "Hello", timestamp: 2000 };
    expect(announcementIsFresh(announcement, { announcementId: "a1", announcementTs: 1000 })).toBe(true);
    expect(announcementIsFresh(announcement, { announcementId: "a2", announcementTs: 2000 })).toBe(false);
    expect(announcementIsFresh({ id: "a3", text: "Old", timestamp: 500 }, { announcementTs: 1000 })).toBe(false);
  });
});
