import { useEffect, useState, type ComponentType } from "react";
import type { PluginHost } from "@sync-rate/plugin-sdk";
import { emptyNotesDoc, newNoteId, readNotesDoc, type NoteItem, type NotesDoc } from "./types";

export interface NotesBoardDashboardPlugin {
  mount: string;
  viewId: string;
  label: string;
  graphKind: string;
  Component: ComponentType<{ host: PluginHost }>;
  readDoc: (raw: unknown) => NotesDoc | null;
}

function NotesView({ host }: { host: PluginHost }) {
  const doc = (host.doc as NotesDoc | null) ?? null;
  const [draft, setDraft] = useState<NotesDoc>(() => doc ?? emptyNotesDoc());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editText, setEditText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSave = Boolean(host.projectId);

  useEffect(() => {
    setDraft(doc ?? emptyNotesDoc());
    setEditingId(null);
  }, [doc]);

  const persist = async (next: NotesDoc) => {
    setBusy(true);
    setError(null);
    try {
      await host.onSave(next);
      setDraft(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (note: NoteItem) => {
    setEditingId(note.id);
    setEditTitle(note.title);
    setEditText(note.text);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
    setEditText("");
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const next: NotesDoc = {
      ...draft,
      notes: draft.notes.map((n) =>
        n.id === editingId ? { ...n, title: editTitle.trim() || "Note", text: editText } : n,
      ),
    };
    await persist(next);
    cancelEdit();
  };

  const addNote = async () => {
    const note: NoteItem = { id: newNoteId(), title: "New note", text: "" };
    const next: NotesDoc = { ...draft, notes: [note, ...draft.notes] };
    await persist(next);
    startEdit(note);
  };

  const removeNote = async (id: string) => {
    const next: NotesDoc = { ...draft, notes: draft.notes.filter((n) => n.id !== id) };
    if (editingId === id) cancelEdit();
    await persist(next);
  };

  return (
    <div className="h-full overflow-auto p-4 space-y-3" data-testid="notes-board-view">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !canSave}
          onClick={() => void addNote()}
          className="rounded-lg bg-accent/90 hover:bg-accent text-on-accent font-medium px-3 py-1.5 text-xs disabled:opacity-40"
          data-testid="notes-add"
        >
          Add note
        </button>
        {!canSave && <span className="text-[11px] text-text-muted">Open a project to save notes.</span>}
        {error && <span className="text-[11px] text-red-300">{error}</span>}
      </div>

      {draft.notes.length === 0 ? (
        <div className="flex items-center justify-center min-h-[200px] text-sm text-text-muted" data-testid="notes-board-empty">
          No notes yet. Click Add note to create one.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {draft.notes.map((note) => {
            const editing = editingId === note.id;
            return (
              <div key={note.id} className="rounded-xl border border-border-subtle bg-panel p-3 min-h-[140px] flex flex-col gap-2">
                {editing ? (
                  <>
                    <input
                      className="w-full rounded-md bg-elevated border border-border-subtle px-2 py-1 text-sm font-semibold"
                      value={editTitle}
                      disabled={busy}
                      onChange={(e) => setEditTitle(e.target.value)}
                      aria-label="Note title"
                    />
                    <textarea
                      className="w-full flex-1 min-h-[80px] rounded-md bg-elevated border border-border-subtle px-2 py-1 text-xs text-text-secondary"
                      value={editText}
                      disabled={busy}
                      onChange={(e) => setEditText(e.target.value)}
                      aria-label="Note text"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-auto">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void saveEdit()}
                        className="rounded-md bg-accent/90 text-on-accent px-2 py-1 text-[11px] disabled:opacity-40"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={cancelEdit}
                        className="rounded-md border border-border-subtle px-2 py-1 text-[11px] text-text-secondary disabled:opacity-40"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="font-heading text-sm font-semibold">{note.title}</h3>
                    <p className="text-xs text-text-secondary whitespace-pre-wrap flex-1">{note.text || "—"}</p>
                    <div className="flex flex-wrap gap-1.5 mt-auto">
                      <button
                        type="button"
                        disabled={busy || !canSave}
                        onClick={() => startEdit(note)}
                        className="rounded-md border border-border-subtle px-2 py-1 text-[11px] text-text-secondary disabled:opacity-40"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy || !canSave}
                        onClick={() => void removeNote(note.id)}
                        className="rounded-md border border-red-400/40 text-red-300 px-2 py-1 text-[11px] disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const dashboardPlugin: NotesBoardDashboardPlugin = {
  mount: "notes-board",
  viewId: "notes",
  label: "Notes",
  graphKind: "notes",
  Component: NotesView,
  readDoc: readNotesDoc,
};

export default dashboardPlugin;
