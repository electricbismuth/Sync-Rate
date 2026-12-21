import { useEffect, useMemo, useState } from "react";
import { architectureMermaid } from "@sync-rate/schema/maps";
import { changeMarks, withProposals } from "@sync-rate/schema/changes";
import { startSyncJob } from "../lib/syncRateApi";
import { markClass, OP_TEXT, OP_TEXT_CLASS, toMark } from "../lib/srMarks";
import { useSyncRateStore } from "../syncRateStore";

type Pane = "diagram" | "table" | "mermaid";

/** Plain-language zone diagram of the programs and how they talk. */
export default function SrArchitectureView() {
  const baseDoc = useSyncRateStore((s) => s.architecture);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const selectedId = useSyncRateStore((s) => s.archSelectedId);
  const setSelectedId = useSyncRateStore((s) => s.selectArch);
  const viewFocus = useSyncRateStore((s) => s.viewFocus);
  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const doc = useMemo(() => withProposals("architecture", baseDoc, changes, projectName), [baseDoc, changes, projectName]);
  const marks = useMemo(() => changeMarks(changes, "architecture"), [changes]);
  const session = useSyncRateStore((s) => s.session);
  const running = useSyncRateStore((s) => s.syncJob?.status === "running");
  const setSyncJob = useSyncRateStore((s) => s.setSyncJob);
  const setView = useSyncRateStore((s) => s.setView);
  const setError = useSyncRateStore((s) => s.setError);
  const [pane, setPane] = useState<Pane>("diagram");
  const [copied, setCopied] = useState(false);

  const mermaid = useMemo(() => (doc ? architectureMermaid(doc) : ""), [doc]);

  useEffect(() => {
    if (viewFocus?.view !== "architecture") return;
    const isLink = doc?.connections.some((link) => link.id === viewFocus.id);
    if (isLink) setPane("table");
    else if (pane === "mermaid") setPane("diagram");
    const timer = window.setTimeout(() => {
      document.querySelector(`[data-arch-id="${CSS.escape(viewFocus.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [viewFocus]);
  const byId = new Map((doc?.containers ?? []).map((box) => [box.id, box.name]));

  const build = async () => {
    if (!session) return;
    try {
      setSyncJob(await startSyncJob({ path: session.projectPath, phases: ["architecture"] }));
      setView("sync");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  if (!doc) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-md text-center space-y-3">
          <h2 className="font-heading text-lg font-semibold">No architecture yet</h2>
          <p className="text-sm text-text-secondary">
            Architecture is a picture of the programs, where they run, and what they send each other.
            The code-first scan runs first, then the agent writes this picture.
          </p>
          <button type="button" disabled={running || !session} onClick={() => void build()} className="rounded-lg bg-accent/90 text-on-accent text-sm font-medium px-4 py-2 disabled:opacity-40">
            {running ? "A sync is already running" : "Build architecture"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold">{doc.projectName}</h2>
          <p className="text-sm text-text-secondary mt-1 max-w-3xl">{doc.summary || doc.description}</p>
        </div>
        <button type="button" disabled={running} onClick={() => void build()} className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs disabled:opacity-40">
          Rebuild
        </button>
      </div>
      <div className="flex gap-1">
        {(["diagram", "table", "mermaid"] as Pane[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setPane(id)}
            className={`rounded-lg px-3 py-1 text-xs capitalize ${pane === id ? "bg-accent/15 text-accent" : "text-text-secondary hover:bg-elevated"}`}
          >
            {id}
          </button>
        ))}
      </div>

      {pane === "diagram" && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {doc.zones.map((zone) => (
            <div key={zone.id} className="min-w-56 flex-1 rounded-xl border border-border-subtle bg-elevated/30 p-3 space-y-2">
              <h3 className="text-xs uppercase tracking-wide text-text-muted">{zone.name}</h3>
              {doc.containers.filter((box) => box.zoneId === zone.id).map((box) => (
                <button
                  key={box.id}
                  type="button"
                  data-arch-id={box.id}
                  onClick={() => setSelectedId(box.id === selectedId ? null : box.id)}
                  title={marks.get(box.id)?.note || undefined}
                  className={`w-full text-left rounded-lg border px-3 py-2 ${box.id === selectedId ? "border-accent/60 bg-accent/10" : "border-border-subtle bg-panel"} ${markClass(toMark(marks.get(box.id)))}`}
                >
                  <div className={`text-sm font-medium ${marks.get(box.id)?.op === "remove" ? "line-through" : ""}`}>{box.name}</div>
                  {marks.get(box.id) && (
                    <div className={`text-[10px] ${OP_TEXT_CLASS[marks.get(box.id)!.op]}`}>
                      {marks.get(box.id)!.status === "proposed" ? "proposed " : ""}{OP_TEXT[marks.get(box.id)!.op].toLowerCase()}
                    </div>
                  )}
                  {box.productName && <div className="text-[11px] text-text-muted">{box.productName}</div>}
                  <p className="text-xs text-text-secondary mt-1 line-clamp-3">{box.purpose}</p>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {pane === "table" && (
        <div className="overflow-auto rounded-xl border border-border-subtle">
          <table className="w-full text-xs">
            <thead className="text-left text-text-muted">
              <tr>
                <th className="p-2">From</th>
                <th className="p-2">To</th>
                <th className="p-2">What</th>
                <th className="p-2">How</th>
              </tr>
            </thead>
            <tbody>
              {doc.connections.map((link) => (
                <tr
                  key={link.id}
                  data-arch-id={link.id}
                  onClick={() => setSelectedId(link.id === selectedId ? null : link.id)}
                  title={marks.get(link.id)?.note || undefined}
                  className={`border-t border-border-subtle cursor-pointer ${link.id === selectedId ? "bg-accent/10" : "hover:bg-elevated/50"} ${markClass(toMark(marks.get(link.id)))}`}
                >
                  <td className="p-2">{byId.get(link.from) ?? link.from}</td>
                  <td className="p-2">{byId.get(link.to) ?? link.to}</td>
                  <td className="p-2">{link.what}</td>
                  <td className="p-2 text-text-muted">{link.method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pane === "mermaid" && (
        <div className="space-y-2">
          <button
            type="button"
            className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs"
            onClick={() => {
              void navigator.clipboard.writeText(mermaid);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? "Copied" : "Copy Mermaid"}
          </button>
          <pre className="rounded-xl bg-elevated/50 border border-border-subtle p-3 text-xs font-mono overflow-auto whitespace-pre-wrap">{mermaid}</pre>
        </div>
      )}

      {doc.flow && (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">{doc.flow.name}</h3>
          <ol className="list-decimal list-inside text-xs text-text-secondary space-y-1">
            {doc.flow.steps.map((step) => <li key={step.order}>{step.text}</li>)}
          </ol>
        </div>
      )}
      {doc.unknowns.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Still unknown</h3>
          <ul className="text-xs text-text-secondary space-y-1">
            {doc.unknowns.map((item) => (
              <li key={item.item}>{item.item}{item.whereToLook ? ` Look in: ${item.whereToLook}` : ""}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
