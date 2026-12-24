import { useEffect, useRef, useState } from "react";
import { fetchHelpFeed } from "../lib/syncRateApi";
import {
  CHANNEL_URL,
  REPO_URL,
  SYNC_RATE_VERSION,
  hasHelpNotice,
  isNewerVersion,
  parseHelpFeed,
  readHelpSeen,
  writeHelpSeen,
  type HelpFeed,
} from "../lib/srHelpFeed";

const DOCS_URL = "https://github.com/electricbismuth/Sync-Rate/tree/main/docs";
const VIDEOS_URL = "https://www.youtube.com/playlist?list=PLHZt4fuwlAxE";
const README_URL = "https://github.com/electricbismuth/Sync-Rate#readme";

/** Help menu to the right of Settings: docs, videos, about, and a version/announcement banner. */
export default function SrHelpMenu() {
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<HelpFeed | null>(null);
  const [reached, setReached] = useState(false);
  const [notice, setNotice] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchHelpFeed()
      .then((res) => {
        if (cancelled) return;
        const parsed = res.ok ? parseHelpFeed(res.feed) : null;
        setReached(Boolean(parsed));
        setFeed(parsed);
        setNotice(hasHelpNotice(parsed, readHelpSeen()));
      })
      .catch(() => {
        if (cancelled) return;
        setReached(false);
        setFeed(null);
        setNotice(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openHelp = () => {
    setOpen((wasOpen) => {
      if (wasOpen) return false;
      writeHelpSeen(feed);
      setNotice(false);
      return true;
    });
  };

  const announcement = feed?.announcement;
  const newer = isNewerVersion(feed?.version, SYNC_RATE_VERSION);

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={openHelp}
        className={`rounded-lg px-3 py-1.5 text-xs ${
          open
            ? "bg-accent/15 text-accent"
            : notice
              ? "text-text-secondary border border-amber-300/80 ring-1 ring-amber-300/40 hover:bg-elevated"
              : "text-text-secondary hover:bg-elevated"
        }`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="help-menu"
      >
        Help
        {notice && (
          <span className="ml-1 font-bold text-amber-300" data-testid="help-menu-notice" aria-label="New help notice">
            !
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 z-50 w-72 rounded-xl border border-border-subtle bg-panel shadow-2xl p-1"
          data-testid="help-menu-panel"
        >
          <a
            role="menuitem"
            href={DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="block w-full text-left rounded-lg px-3 py-2 hover:bg-elevated"
            data-testid="help-menu-docs"
          >
            <div className="text-sm text-text-primary">Documentation</div>
            <div className="text-[11px] text-text-muted">Quick starts and full guide on GitHub</div>
          </a>
          <a
            role="menuitem"
            href={VIDEOS_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="block w-full text-left rounded-lg px-3 py-2 hover:bg-elevated"
            data-testid="help-menu-videos"
          >
            <div className="text-sm text-text-primary">Tutorial videos</div>
            <div className="text-[11px] text-text-muted">Watch walkthroughs on YouTube</div>
          </a>
          <div
            className="border-t border-border-subtle mt-1 px-3 py-2.5 space-y-1.5"
            data-testid="help-menu-banner"
          >
            <p className="text-[11px] text-text-primary">Sync Rate {SYNC_RATE_VERSION}</p>
            {reached && newer && (
              <p className="text-[11px] text-amber-200">
                A newer version is listed: {feed?.version}
                {feed?.downloadUrl ? (
                  <>
                    {" "}
                    <a
                      href={feed.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent hover:underline"
                      data-testid="help-menu-download"
                    >
                      Download
                    </a>
                  </>
                ) : null}
              </p>
            )}
            {reached && announcement && (
              <p className="text-[11px] text-text-secondary leading-snug">
                {announcement.text}{" "}
                {announcement.link ? (
                  <a
                    href={announcement.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                    data-testid="help-menu-announcement-link"
                  >
                    {announcement.linkLabel || "Open"}
                  </a>
                ) : null}
              </p>
            )}
            {!reached && (
              <p className="text-[11px] text-text-muted leading-snug">
                Could not reach the update feed. Please{" "}
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                  star the Sync Rate repo
                </a>
                {" "}and like and subscribe on{" "}
                <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                  Electric Bismuth YouTube
                </a>
                .
              </p>
            )}
          </div>
          <div className="border-t border-border-subtle mt-1 px-3 py-2.5 space-y-1.5" data-testid="help-menu-about">
            <p className="text-[11px] text-text-secondary leading-snug">
              Sync Rate is made by{" "}
              <span className="text-text-primary">Electric Bismuth</span>.
            </p>
            <p className="text-[11px] text-text-muted leading-snug">
              © {new Date().getFullYear()} Electric Bismuth. All rights reserved.
            </p>
            <a
              href={README_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="inline-block text-[11px] text-accent hover:underline"
              data-testid="help-menu-readme"
            >
              Project README on GitHub
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
