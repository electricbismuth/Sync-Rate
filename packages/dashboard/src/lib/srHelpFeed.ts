/** Parse and compare the Electric Bismuth Sync Rate feed. Offline-safe. */

export const SYNC_RATE_VERSION = "0.1.1";
export const HELP_FEED_URL = "https://electricbismuth.com/feed/syncrate.json";
export const HELP_SEEN_KEY = "sync-rate.help.seen";
export const REPO_URL = "https://github.com/electricbismuth/Sync-Rate";
export const CHANNEL_URL = "https://www.youtube.com/playlist?list=PLHZt4fuwlAxE";

export interface HelpAnnouncement {
  id: string;
  text: string;
  link?: string;
  linkLabel?: string;
  timestamp: number;
}

export interface HelpFeed {
  version?: string;
  downloadUrl?: string;
  announcement?: HelpAnnouncement;
}

export interface HelpSeen {
  announcementId?: string;
  announcementTs?: number;
  version?: string;
}

function rec(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseTimestamp(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  const raw = str(value);
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return parseTimestamp(Number(raw));
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function isActiveWindow(row: Record<string, unknown>, now: number): boolean {
  if (row.active === false) return false;
  const start = parseTimestamp(row.startAt);
  const end = parseTimestamp(row.endAt);
  if (start && now < start) return false;
  if (end && now > end) return false;
  return true;
}

function parseAnnouncement(raw: unknown, fallbackTs: number, now = Date.now()): HelpAnnouncement | undefined {
  if (typeof raw === "string" && raw.trim()) {
    const text = raw.trim();
    return { id: text.slice(0, 48), text, timestamp: fallbackTs || 0 };
  }
  const row = rec(raw);
  if (!row) return undefined;
  if (!isActiveWindow(row, now)) return undefined;
  const text = str(row.message) || str(row.text) || str(row.body) || str(row.title);
  if (!text) return undefined;
  const timestamp =
    parseTimestamp(row.postedAt ?? row.timestamp ?? row.updatedAt ?? row.date ?? row.time) || fallbackTs || 0;
  const link = str(row.link) || str(row.url) || str(row.href) || undefined;
  const linkLabel = str(row.linkLabel) || undefined;
  const id = str(row.id) || `${timestamp}:${text.slice(0, 32)}`;
  return { id, text, link, linkLabel, timestamp };
}

/** Accept Electric Bismuth feed schema and a few older shapes. */
export function parseHelpFeed(raw: unknown, now = Date.now()): HelpFeed | null {
  const data = rec(raw);
  if (!data) return null;

  const latest = rec(data.latest);
  const version =
    str(latest?.version) || str(data.version) || str(data.latestVersion) || undefined;
  const downloadUrl = str(latest?.downloadUrl) || str(data.downloadUrl) || undefined;
  const fallbackTs = parseTimestamp(data.updatedAt ?? data.timestamp ?? data.date);

  let announcement = parseAnnouncement(data.announcement, fallbackTs, now);
  if (!announcement && Array.isArray(data.announcements)) {
    const parsed = data.announcements
      .map((item) => parseAnnouncement(item, fallbackTs, now))
      .filter((item): item is HelpAnnouncement => Boolean(item))
      .sort((a, b) => b.timestamp - a.timestamp);
    announcement = parsed[0];
  }
  if (!announcement) {
    announcement = parseAnnouncement(
      { text: data.text || data.message, link: data.link || data.url, timestamp: fallbackTs, id: data.id },
      fallbackTs,
      now,
    );
  }
  if (!version && !announcement) return null;
  return { version, downloadUrl, announcement };
}

export function compareVersions(a: string, b: string): number {
  const left = a.replace(/^v/i, "").split(/[.+-]/).map((part) => Number.parseInt(part, 10) || 0);
  const right = b.replace(/^v/i, "").split(/[.+-]/).map((part) => Number.parseInt(part, 10) || 0);
  const n = Math.max(left.length, right.length);
  for (let i = 0; i < n; i++) {
    const d = (left[i] ?? 0) - (right[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(remote: string | undefined, local: string): boolean {
  return Boolean(remote && compareVersions(remote, local) > 0);
}

export function announcementIsFresh(announcement: HelpAnnouncement | undefined, seen: HelpSeen): boolean {
  if (!announcement) return false;
  if (seen.announcementId && seen.announcementId === announcement.id) return false;
  if (seen.announcementTs && announcement.timestamp && announcement.timestamp <= seen.announcementTs) return false;
  return true;
}

export function hasHelpNotice(feed: HelpFeed | null, seen: HelpSeen, localVersion = SYNC_RATE_VERSION): boolean {
  if (!feed) return false;
  if (isNewerVersion(feed.version, localVersion) && seen.version !== feed.version) return true;
  return announcementIsFresh(feed.announcement, seen);
}

export function readHelpSeen(): HelpSeen {
  try {
    const raw = localStorage.getItem(HELP_SEEN_KEY);
    const data = raw ? rec(JSON.parse(raw)) : null;
    if (!data) return {};
    return {
      announcementId: str(data.announcementId) || undefined,
      announcementTs: parseTimestamp(data.announcementTs) || undefined,
      version: str(data.version) || undefined,
    };
  } catch {
    return {};
  }
}

export function writeHelpSeen(feed: HelpFeed | null): void {
  if (!feed) return;
  const seen: HelpSeen = {
    announcementId: feed.announcement?.id,
    announcementTs: feed.announcement?.timestamp,
    version: feed.version,
  };
  try {
    localStorage.setItem(HELP_SEEN_KEY, JSON.stringify(seen));
  } catch {
    /* storage unavailable */
  }
}
