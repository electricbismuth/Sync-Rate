/** Notes board document stored as .sync-rate/notes.json */
export interface NoteItem {
  id: string;
  title: string;
  text: string;
  x?: number;
  y?: number;
}

export interface NotesDoc {
  version: string;
  kind: "notes";
  projectName?: string;
  summary?: string;
  notes: NoteItem[];
}

export function emptyNotesDoc(projectName = "project"): NotesDoc {
  return {
    version: "1.0.0",
    kind: "notes",
    projectName,
    summary: "",
    notes: [],
  };
}

export function newNoteId(): string {
  return `note:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function readNotesDoc(raw: unknown): NotesDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const notes = Array.isArray(d.notes) ? d.notes : [];
  return {
    version: String(d.version || "1.0.0"),
    kind: "notes",
    projectName: typeof d.projectName === "string" ? d.projectName : undefined,
    summary: typeof d.summary === "string" ? d.summary : undefined,
    notes: notes
      .filter((n): n is Record<string, unknown> => Boolean(n) && typeof n === "object")
      .map((n, i) => ({
        id: String(n.id || `note:${i}`),
        title: String(n.title || "Note"),
        text: String(n.text || ""),
        ...(typeof n.x === "number" ? { x: n.x } : {}),
        ...(typeof n.y === "number" ? { y: n.y } : {}),
      })),
  };
}
