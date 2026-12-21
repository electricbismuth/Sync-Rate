import { useEffect, useMemo, useRef, useState } from "react";
import { fetchSource } from "../lib/syncRateApi";
import { useSyncRateStore } from "../syncRateStore";
import SrSidePane from "./SrSidePane";

/** Source file with line numbers, search, and a jump to the requested line. */
export default function SrCodePreview() {
  const preview = useSyncRateStore((s) => s.codePreview);
  const close = useSyncRateStore((s) => s.closeCodePreview);
  const paneReturn = useSyncRateStore((s) => s.paneReturnStack[s.paneReturnStack.length - 1] ?? null);
  const returnToPane = useSyncRateStore((s) => s.returnToPane);
  const root = useSyncRateStore((s) => s.session?.projectPath ?? "");
  const [loaded, setLoaded] = useState<{ file: string; text: string }>({ file: "", text: "" });
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!preview || !root) return;
    if (loaded.file === preview.file) return;
    let cancelled = false;
    setError(null);
    void fetchSource(root, preview.file)
      .then((res) => { if (!cancelled) setLoaded({ file: preview.file, text: res.text }); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); });
    return () => { cancelled = true; };
  }, [preview?.file, root]);

  const ready = Boolean(preview) && loaded.file === preview?.file;
  const lines = useMemo(() => (ready ? loaded.text.split("\n") : []), [ready, loaded.text]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return lines.map((line, i) => (line.toLowerCase().includes(q) ? i + 1 : 0)).filter(Boolean);
  }, [lines, query]);

  useEffect(() => {
    setHit(0);
  }, [preview?.nonce]);

  useEffect(() => {
    if (!ready || !scroller.current) return;
    const line = query.trim() && matches.length ? matches[hit % matches.length] : preview?.line;
    if (!line) return;
    const frame = requestAnimationFrame(() => {
      scroller.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, lines, preview?.line, preview?.nonce, hit, matches.length]);

  if (!preview) return null;

  return (
    <SrSidePane
      id="code"
      defaultWidth={440}
      header={
        <>
          <div className="min-w-0 px-1">
            <div className="text-xs font-mono truncate">{preview.file}</div>
            <div className="text-[10px] text-text-muted">Line {preview.line}</div>
          </div>
          <button
            type="button"
            className="ml-auto text-xs text-text-secondary hover:text-text-primary px-1"
            onClick={() => (paneReturn ? returnToPane() : close())}
          >
            Close
          </button>
        </>
      }
    >
    <div className="h-full flex flex-col min-h-0">
      <form
        className="px-3 py-2 flex gap-2 border-b border-border-subtle"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches.length) setHit((n) => (n + 1) % matches.length);
        }}
      >
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setHit(0); }}
          placeholder="Search in file"
          className="flex-1 min-w-0 rounded-lg bg-elevated border border-border-subtle px-2 py-1 text-xs"
        />
        <span className="text-[10px] text-text-muted self-center">{matches.length ? `${(hit % matches.length) + 1}/${matches.length}` : "0"}</span>
      </form>
      {error && <p className="p-3 text-xs text-red-300">{error}</p>}
      <div ref={scroller} className="flex-1 overflow-auto font-mono text-[11px] leading-5">
        {lines.map((line, i) => {
          const n = i + 1;
          const q = query.trim().toLowerCase();
          const active = n === preview.line;
          const found = q && line.toLowerCase().includes(q);
          return (
            <div key={n} data-line={n} className={`flex ${active ? "bg-accent/20" : found ? "bg-elevated" : ""}`}>
              <span className="w-10 shrink-0 text-right pr-2 text-text-muted select-none">{n}</span>
              <span className="whitespace-pre text-text-primary">{line || " "}</span>
            </div>
          );
        })}
      </div>
    </div>
    </SrSidePane>
  );
}
