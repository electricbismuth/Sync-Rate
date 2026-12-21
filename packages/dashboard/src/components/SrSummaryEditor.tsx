import { useEffect, useState } from "react";
import { NEEDS_BUILD, summaryField, type ChangeView } from "@sync-rate/schema/changes";
import { resolveTrackedChanges, saveMapEdit, useSyncRateStore } from "../syncRateStore";
import { OP_TEXT_CLASS } from "../lib/srMarks";
import { btn, btnAccent } from "./SrTraceBits";

/**
 * Editable summary / purpose / text of one map item. Saving writes the map and
 * records a change that stays until the agent builds the code to match.
 */
export default function SrSummaryEditor({
  view,
  nodeId,
  itemKind,
  field,
  value,
  label,
  title,
  placeholder = "No summary yet.",
  singleLine = false,
}: {
  view: ChangeView;
  nodeId: string;
  itemKind?: string;
  field?: string;
  value: string;
  label: string;
  title?: string;
  placeholder?: string;
  singleLine?: boolean;
}) {
  const target = field ?? summaryField(view, itemKind);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const change = useSyncRateStore((s) =>
    s.changes.changes.find((c) => c.view === view && c.nodeId === nodeId && c.field === target && c.status !== "built"),
  );

  useEffect(() => {
    setEditing(false);
    setDraft(value);
  }, [nodeId, value]);

  const save = async () => {
    setSaving(true);
    try {
      await saveMapEdit({ view, nodeId, itemKind, field: target, value: draft.trim(), label });
      setEditing(false);
    } catch {
      /* error shown in the status bar */
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1.5" data-testid="summary-editor">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold text-text-muted flex-1">{title ?? (target === "purpose" ? "Purpose" : target === "text" ? "Text" : "Summary")}</h3>
        {change && (
          <span className={`text-[10px] ${OP_TEXT_CLASS.modify}`} title={change.note}>
            {change.status === "proposed" ? "Proposed change" : NEEDS_BUILD.has(change.status) ? "Changed, waiting for build" : ""}
          </span>
        )}
        {!editing && (
          <button type="button" className={btn} onClick={() => setEditing(true)} data-testid="summary-edit">Edit</button>
        )}
      </div>
      {editing ? (
        <>
          {singleLine ? (
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full rounded-md border border-border-subtle bg-elevated px-2 py-1 text-sm"
              autoFocus
            />
          ) : (
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={5}
              className="w-full rounded-md border border-border-subtle bg-elevated px-2 py-1 text-sm"
              autoFocus
            />
          )}
          <div className="flex gap-1.5">
            <button type="button" className={btnAccent} disabled={saving || draft.trim() === value.trim()} onClick={() => void save()} data-testid="summary-save">
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" className={btn} onClick={() => { setEditing(false); setDraft(value); }}>Cancel</button>
          </div>
        </>
      ) : (
        <p className={`text-sm whitespace-pre-wrap ${value ? "text-text-secondary" : "text-text-muted"} ${change ? "border-l-2 border-amber-400 pl-2" : ""}`}>
          {value || placeholder}
        </p>
      )}
      {change && !editing && change.status !== "proposed" && (
        <div className="flex items-center gap-2 text-[10px] text-text-muted">
          <span className="truncate flex-1">Was: {String(change.before ?? "") || "(empty)"}</span>
          <button type="button" className="underline hover:text-text-primary" onClick={() => void resolveTrackedChanges([change.id], "discard")}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
