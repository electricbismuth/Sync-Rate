import { useCallback, useEffect, useState } from "react";
import { browseFolders, createFolder, type BrowseListing } from "../lib/syncRateApi";

const LAST_KEY = "sync-rate-browse-last";

/** Pick a project folder by clicking through this computer's directories. */
export default function SrFolderBrowser({
  onPick,
  onClose,
  title = "Browse for a folder",
  pickLabel = "Use this folder",
}: {
  onPick: (path: string) => void;
  onClose: () => void;
  title?: string;
  pickLabel?: string;
}) {
  const [listing, setListing] = useState<BrowseListing | null>(null);
  const [typed, setTyped] = useState("");
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState("");
  const [making, setMaking] = useState(false);

  const go = useCallback(async (dir: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const next = await browseFolders(dir ?? undefined, hidden);
      setListing(next);
      setTyped(next.path);
      localStorage.setItem(LAST_KEY, next.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [hidden]);

  useEffect(() => {
    void go(localStorage.getItem(LAST_KEY));
  }, [go]);

  const makeFolder = async () => {
    if (!listing || !newName.trim()) return;
    setMaking(true);
    setError(null);
    try {
      const made = await createFolder(listing.path, newName.trim());
      setNewName("");
      await go(made.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMaking(false);
    }
  };

  return (
    <div className="rounded-xl border border-border-subtle bg-surface p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button type="button" className="text-xs text-text-secondary hover:text-text-primary" onClick={onClose}>Close</button>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void go(typed.trim() || null); }}>
        <button type="button" disabled={!listing?.parent || loading} onClick={() => listing?.parent && void go(listing.parent)} className="rounded-lg border border-border-subtle px-2 text-sm disabled:opacity-40">Up</button>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} className="flex-1 min-w-0 rounded-lg bg-elevated border border-border-subtle px-2 py-1 text-xs font-mono" />
        <button type="submit" className="rounded-lg border border-border-subtle px-2 text-xs">Go</button>
      </form>
      <div className="flex flex-wrap items-center gap-1">
        {listing?.shortcuts.map((s) => (
          <button key={s.path} type="button" onClick={() => void go(s.path)} className="rounded-full border border-border-subtle px-2 py-0.5 text-[11px] text-text-secondary">{s.label}</button>
        ))}
        <label className="ml-auto flex items-center gap-1 text-[11px] text-text-secondary">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Hidden folders
        </label>
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <div className="h-52 overflow-auto rounded-lg border border-border-subtle bg-root">
        {loading && !listing && <p className="p-3 text-xs text-text-muted">Loading…</p>}
        {listing?.entries.length === 0 && <p className="p-3 text-xs text-text-muted">No folders here.</p>}
        {listing?.entries.map((entry) => (
          <button
            key={entry.path}
            type="button"
            onClick={() => void go(entry.path)}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs border-b border-border-subtle hover:bg-elevated"
          >
            <span className="flex-1 truncate">{entry.name}</span>
            {entry.hasGraph && <span className="text-[10px] text-accent">scanned</span>}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void makeFolder();
        }}
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New folder name"
          className="flex-1 min-w-0 rounded-lg bg-elevated border border-border-subtle px-2 py-1 text-xs"
          data-testid="browse-new-folder"
        />
        <button type="submit" disabled={!listing || making || !newName.trim()} className="rounded-lg border border-border-subtle px-2 text-xs disabled:opacity-40">
          Create folder
        </button>
      </form>
      <button
        type="button"
        disabled={!listing}
        onClick={() => listing && onPick(listing.path)}
        className="rounded-lg bg-accent/90 text-on-accent text-sm font-medium px-3 py-1.5 disabled:opacity-40"
      >
        {pickLabel}
      </button>
    </div>
  );
}
