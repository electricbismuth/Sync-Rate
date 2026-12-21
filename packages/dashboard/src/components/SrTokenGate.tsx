import { useState } from "react";
import { fetchHealth, readToken, writeToken } from "../lib/syncRateApi";

export default function SrTokenGate({ onReady }: { onReady: () => void }) {
  const [token, setToken] = useState(() => readToken());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      writeToken(token.trim());
      await fetchHealth();
      onReady();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex items-center justify-center p-6">
      <form onSubmit={submit} className="glass w-full max-w-md rounded-2xl p-6 space-y-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Sync Rate</h1>
          <p className="text-sm text-text-secondary mt-1">
            Enter the access token printed by the Sync Rate sidecar.
          </p>
        </div>
        <label className="block text-xs text-text-muted">
          Access token
          <input
            className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm text-text-primary"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {error && <p className="text-sm text-red-300">{error}</p>}
        <button
          type="submit"
          disabled={busy || !token.trim()}
          className="w-full rounded-lg bg-accent/90 hover:bg-accent text-on-accent font-medium text-sm py-2 disabled:opacity-40"
        >
          {busy ? "Checking…" : "Open dashboard"}
        </button>
      </form>
    </div>
  );
}
