import { useEffect, useRef } from "react";
import { latestAskQuery } from "../lib/srAskChips";
import { fetchAsk, startAsk, stopAsk } from "../lib/syncRateApi";
import { useSyncRateStore } from "../syncRateStore";
import SrChipText from "./SrChipText";

/** Read-only agent chat. Answers cite graph nodes, source lines, and Code Map queries as chips. History stays when you leave the tab. */
export default function SrAskChat() {
  const session = useSyncRateStore((s) => s.session);
  const askSeed = useSyncRateStore((s) => s.askSeed);
  const lines = useSyncRateStore((s) => s.askChat.lines);
  const draft = useSyncRateStore((s) => s.askChat.draft);
  const turnId = useSyncRateStore((s) => s.askChat.turnId);
  const error = useSyncRateStore((s) => s.askChat.error);
  const setAskChat = useSyncRateStore((s) => s.setAskChat);
  const applyAskQuery = useSyncRateStore((s) => s.applyAskQuery);
  const audioMode = useSyncRateStore((s) => s.agentAudio.mode);
  const scroller = useRef<HTMLDivElement>(null);
  const liveQueryKey = useRef<string | null>(null);

  useEffect(() => {
    if (!turnId) {
      liveQueryKey.current = null;
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const turn = await fetchAsk(turnId);
        if (cancelled) return;
        const cur = useSyncRateStore.getState().askChat.lines;
        const next = [...cur];
        const last = next[next.length - 1];
        if (last?.role === "assistant") next[next.length - 1] = { role: "assistant", text: turn.text || last.text };
        setAskChat({ lines: next });

        const query = latestAskQuery(turn.text || "");
        if (query) {
          const key = `${query.label}\0${query.nodeIds.join(",")}`;
          if (liveQueryKey.current !== key) {
            liveQueryKey.current = key;
            applyAskQuery(query.label, query.nodeIds);
          }
        }

        if (turn.status !== "running") {
          setAskChat({ turnId: null, ...(turn.error && turn.error !== "stopped" ? { error: turn.error } : {}) });
        }
      } catch (err) {
        if (!cancelled) setAskChat({ error: err instanceof Error ? err.message : String(err) });
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 900);
    return () => { cancelled = true; clearInterval(timer); };
  }, [turnId, setAskChat, applyAskQuery]);

  useEffect(() => {
    if (askSeed) setAskChat({ draft: askSeed.text });
  }, [askSeed, setAskChat]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [lines]);

  const send = async () => {
    if (!session || !draft.trim() || turnId) return;
    const message = draft.trim();
    liveQueryKey.current = null;
    setAskChat({ draft: "", error: null, lines: [...lines, { role: "user", text: message }, { role: "assistant", text: "" }] });
    try {
      const history = lines.map((l) => ({ role: l.role, text: l.text }));
      const turn = await startAsk({ path: session.projectPath, message, history });
      setAskChat({ turnId: turn.id });
    } catch (err) {
      setAskChat({ error: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="h-full flex flex-col p-4 gap-3">
      <div>
        <h2 className="font-heading text-lg font-semibold">Ask</h2>
        <p className="text-xs text-text-secondary mt-1">
          The agent can read this project and query the Code Map while it answers. Use the audio bar above for playback or talk mode.
          Chips are color-coded: green Map opens a node, amber Code opens the source preview, blue Query filters the Code Map.
        </p>
      </div>
      <div ref={scroller} className="flex-1 min-h-0 overflow-auto rounded-xl border border-border-subtle bg-elevated/30 p-3 space-y-3">
        {lines.length === 0 && <p className="text-xs text-text-muted">Ask what a file does, or how two parts connect.</p>}
        {lines.map((line, i) => (
          <div key={i} className={line.role === "user" ? "text-sm" : "text-sm text-text-secondary"}>
            <div className="text-[10px] uppercase tracking-wide text-text-muted mb-1">{line.role === "user" ? "You" : "Agent"}</div>
            {line.role === "assistant" ? <SrChipText text={line.text || (turnId ? "Reading the project…" : "")} /> : <p className="whitespace-pre-wrap">{line.text}</p>}
          </div>
        ))}
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input
          value={draft}
          onChange={(e) => setAskChat({ draft: e.target.value })}
          placeholder={audioMode === "talk" ? "Type here, or speak — mic is on when the agent is quiet" : "Ask about this project"}
          className="flex-1 rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
        />
        {turnId ? (
          <button type="button" className="rounded-lg border border-red-400/40 text-red-300 px-3 text-sm" onClick={() => void stopAsk(turnId)}>Stop</button>
        ) : (
          <button type="submit" disabled={!draft.trim() || !session} className="rounded-lg bg-accent/90 text-on-accent font-medium px-4 text-sm disabled:opacity-40">Ask</button>
        )}
      </form>
    </div>
  );
}
