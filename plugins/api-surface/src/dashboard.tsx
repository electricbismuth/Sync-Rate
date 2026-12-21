import { useEffect, useState, type ComponentType } from "react";
import type { PluginHost } from "@sync-rate/plugin-sdk";
import { emptyApiSurfaceDoc, newEndpointId, readApiSurfaceDoc, type ApiEndpoint, type ApiSurfaceDoc } from "./types";

export interface ApiSurfaceDashboardPlugin {
  mount: string;
  viewId: string;
  label: string;
  graphKind: string;
  Component: ComponentType<{ host: PluginHost }>;
  readDoc: (raw: unknown) => ApiSurfaceDoc | null;
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD", "RPC"];

function ApiSurfaceView({ host }: { host: PluginHost }) {
  const doc = (host.doc as ApiSurfaceDoc | null) ?? null;
  const [draft, setDraft] = useState<ApiSurfaceDoc>(() => doc ?? emptyApiSurfaceDoc());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ method: "GET", path: "/", summary: "", owner: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSave = Boolean(host.projectId);

  useEffect(() => {
    setDraft(doc ?? emptyApiSurfaceDoc());
    setEditingId(null);
  }, [doc]);

  const persist = async (next: ApiSurfaceDoc) => {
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

  const startEdit = (ep: ApiEndpoint) => {
    setEditingId(ep.id);
    setForm({
      method: ep.method || "GET",
      path: ep.path || "/",
      summary: ep.summary || "",
      owner: ep.owner || "",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm({ method: "GET", path: "/", summary: "", owner: "" });
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const next: ApiSurfaceDoc = {
      ...draft,
      endpoints: draft.endpoints.map((ep) =>
        ep.id === editingId
          ? {
              id: ep.id,
              method: form.method.trim().toUpperCase() || "GET",
              path: form.path.trim() || "/",
              summary: form.summary,
              ...(form.owner.trim() ? { owner: form.owner.trim() } : {}),
            }
          : ep,
      ),
    };
    await persist(next);
    cancelEdit();
  };

  const addEndpoint = async () => {
    const ep: ApiEndpoint = { id: newEndpointId(), method: "GET", path: "/api/", summary: "" };
    const next: ApiSurfaceDoc = { ...draft, endpoints: [...draft.endpoints, ep] };
    await persist(next);
    startEdit(ep);
  };

  const removeEndpoint = async (id: string) => {
    const next: ApiSurfaceDoc = { ...draft, endpoints: draft.endpoints.filter((ep) => ep.id !== id) };
    if (editingId === id) cancelEdit();
    await persist(next);
  };

  return (
    <div className="h-full overflow-auto p-4 space-y-3" data-testid="api-surface-view">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !canSave}
          onClick={() => void addEndpoint()}
          className="rounded-lg bg-accent/90 hover:bg-accent text-on-accent font-medium px-3 py-1.5 text-xs disabled:opacity-40"
        >
          Add endpoint
        </button>
        <span className="text-[11px] text-text-muted">
          Or tick API surface under Sync up to have the agent map routes from the Code Map.
        </span>
        {error && <span className="text-[11px] text-red-300">{error}</span>}
      </div>

      {draft.summary ? <p className="text-xs text-text-secondary">{draft.summary}</p> : null}

      {draft.endpoints.length === 0 ? (
        <div className="flex items-center justify-center min-h-[160px] text-sm text-text-muted" data-testid="api-surface-empty">
          No endpoints yet. Add one, or run Sync up with API surface.
        </div>
      ) : (
        <div className="rounded-xl border border-border-subtle overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-elevated/60 text-text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Method</th>
                <th className="px-3 py-2 font-medium">Path</th>
                <th className="px-3 py-2 font-medium">Summary</th>
                <th className="px-3 py-2 font-medium">Owner</th>
                <th className="px-3 py-2 font-medium w-[120px]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {draft.endpoints.map((ep) => {
                const editing = editingId === ep.id;
                if (editing) {
                  return (
                    <tr key={ep.id} className="border-t border-border-subtle/80 bg-elevated/30">
                      <td className="px-2 py-2">
                        <select
                          className="w-full rounded-md bg-panel border border-border-subtle px-1 py-1 font-mono"
                          value={form.method}
                          disabled={busy}
                          onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
                        >
                          {METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          className="w-full rounded-md bg-panel border border-border-subtle px-2 py-1 font-mono"
                          value={form.path}
                          disabled={busy}
                          onChange={(e) => setForm((f) => ({ ...f, path: e.target.value }))}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          className="w-full rounded-md bg-panel border border-border-subtle px-2 py-1"
                          value={form.summary}
                          disabled={busy}
                          onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          className="w-full rounded-md bg-panel border border-border-subtle px-2 py-1"
                          value={form.owner}
                          disabled={busy}
                          onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap gap-1">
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
                            className="rounded-md border border-border-subtle px-2 py-1 text-[11px] disabled:opacity-40"
                          >
                            Cancel
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr key={ep.id} className="border-t border-border-subtle/80">
                    <td className="px-3 py-2 font-mono text-accent">{ep.method}</td>
                    <td className="px-3 py-2 font-mono text-text-primary">{ep.path}</td>
                    <td className="px-3 py-2 text-text-secondary">{ep.summary}</td>
                    <td className="px-3 py-2 text-text-muted">{ep.owner || "—"}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          disabled={busy || !canSave}
                          onClick={() => startEdit(ep)}
                          className="rounded-md border border-border-subtle px-2 py-1 text-[11px] text-text-secondary disabled:opacity-40"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy || !canSave}
                          onClick={() => void removeEndpoint(ep.id)}
                          className="rounded-md border border-red-400/40 text-red-300 px-2 py-1 text-[11px] disabled:opacity-40"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const dashboardPlugin: ApiSurfaceDashboardPlugin = {
  mount: "api-surface",
  viewId: "api",
  label: "API",
  graphKind: "api-surface",
  Component: ApiSurfaceView,
  readDoc: readApiSurfaceDoc,
};

export default dashboardPlugin;
