import { useMemo } from "react";
import { withProposals } from "@sync-rate/schema/changes";
import { useSyncRateStore } from "../syncRateStore";
import SrSummaryEditor from "./SrSummaryEditor";

/** Side pane for Architecture: the clicked program or connection, or an overview. */
export default function SrArchInfo() {
  const baseDoc = useSyncRateStore((s) => s.architecture);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const selectedId = useSyncRateStore((s) => s.archSelectedId);
  const select = useSyncRateStore((s) => s.selectArch);
  const projectName = useSyncRateStore((s) => s.session?.projectPath.split(/[/\\]/).pop() || "project");
  const doc = useMemo(() => withProposals("architecture", baseDoc, changes, projectName), [baseDoc, changes, projectName]);

  if (!doc) return <div className="p-4 text-sm text-text-muted">No architecture yet.</div>;

  const byId = new Map(doc.containers.map((box) => [box.id, box.name]));
  const selected = doc.containers.find((box) => box.id === selectedId) ?? null;
  const link = selected ? null : doc.connections.find((c) => c.id === selectedId) ?? null;

  if (selected) {
    const links = doc.connections.filter((c) => c.from === selected.id || c.to === selected.id);
    return (
      <div className="p-4 space-y-3 text-sm overflow-auto h-full" data-testid="arch-info">
        <div>
          <div className="text-[10px] uppercase tracking-wide text-text-muted">{selected.external ? "Outside program" : "Program"}</div>
          <h2 className="font-heading text-lg font-semibold">{selected.name}</h2>
          {selected.productName && <div className="text-[11px] text-text-muted">{selected.productName}</div>}
        </div>
        <SrSummaryEditor view="architecture" nodeId={selected.id} itemKind="container" value={selected.purpose} label={selected.name} title="Purpose" />
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {selected.location && (<><dt className="text-text-muted">Where</dt><dd>{selected.location}</dd></>)}
          {selected.languages.length > 0 && (<><dt className="text-text-muted">Languages</dt><dd>{selected.languages.join(", ")}</dd></>)}
          {selected.dataStored && (<><dt className="text-text-muted">Stores</dt><dd>{selected.dataStored}</dd></>)}
          {selected.offline && (<><dt className="text-text-muted">Offline</dt><dd>{selected.offline}</dd></>)}
          {selected.confidence && (<><dt className="text-text-muted">Confidence</dt><dd>{selected.confidence}</dd></>)}
        </dl>
        {links.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-text-muted mb-1">Talks to ({links.length})</h3>
            <ul className="space-y-0.5">
              {links.map((c) => (
                <li key={c.id}>
                  <button type="button" className="w-full text-left rounded-md px-1.5 py-1 text-xs text-text-secondary hover:bg-elevated" onClick={() => select(c.id)}>
                    {byId.get(c.from) ?? c.from} to {byId.get(c.to) ?? c.to}
                    {c.what ? `: ${c.what}` : ""}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (link) {
    const from = byId.get(link.from) ?? link.from;
    const to = byId.get(link.to) ?? link.to;
    return (
      <div className="p-4 space-y-3 text-sm overflow-auto h-full" data-testid="arch-info">
        <div>
          <div className="text-[10px] uppercase tracking-wide text-text-muted">Connection</div>
          <h2 className="font-heading text-lg font-semibold">
            <button type="button" className="hover:text-accent" onClick={() => select(link.from)}>{from}</button>
            {" to "}
            <button type="button" className="hover:text-accent" onClick={() => select(link.to)}>{to}</button>
          </h2>
        </div>
        <SrSummaryEditor view="architecture" nodeId={link.id} itemKind="connection" value={link.what} label={`${from} to ${to}`} title="What is sent" singleLine />
        <p className="text-xs text-text-muted">{link.method}{link.direction ? ` · ${link.direction}` : ""}</p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-2 text-sm overflow-auto h-full" data-testid="arch-info-overview">
      <h2 className="font-heading text-lg font-semibold">{doc.projectName}</h2>
      <p className="text-xs text-text-secondary">{doc.summary || doc.description}</p>
      <p className="text-xs text-text-muted">{doc.containers.length} programs · {doc.connections.length} connections</p>
      <p className="text-xs text-text-muted">Click a program box or a row in the table to see its details here.</p>
    </div>
  );
}
