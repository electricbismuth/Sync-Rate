import { useState } from "react";
import { useSyncRateStore } from "../syncRateStore";
import { classicTtsSupported, speakWithClassic, stopClassicSpeech } from "../lib/srClassicTts";
import { loadKokoroFresh, resetKokoroCache, speakWithKokoro, stopKokoroSpeech, webGpuProbe } from "../lib/srKokoro";
import { btn, btnAccent } from "./SrTraceBits";

const SAMPLE =
  "Sync Rate can read your project maps out loud. This short line checks how fast each voice engine starts and finishes on this browser.";

type DebugKind = "classic" | "kokoro-cpu" | "kokoro-gpu";

interface DebugResult {
  kind: DebugKind;
  label: string;
  ok: boolean;
  loadMs: number | null;
  speakMs: number | null;
  totalMs: number;
  detail: string;
}

function stopAll(): void {
  stopKokoroSpeech();
  stopClassicSpeech();
}

/** Temporary TTS compare panel: Classic vs Kokoro CPU vs Kokoro GPU. */
export default function SrAudioDebug() {
  const voice = useSyncRateStore((s) => s.agentAudio.voice);
  const speed = useSyncRateStore((s) => s.agentAudio.speed);
  const [sample, setSample] = useState(SAMPLE);
  const [busy, setBusy] = useState<DebugKind | "all" | null>(null);
  const [log, setLog] = useState<string>("Ready.");
  const [results, setResults] = useState<DebugResult[]>([]);
  const gpuInfo = webGpuProbe();
  const gpu = gpuInfo.available;

  const runOne = async (kind: DebugKind): Promise<DebugResult> => {
    stopAll();
    const label =
      kind === "classic" ? "Classic TTS" : kind === "kokoro-cpu" ? "Kokoro CPU (WASM)" : "Kokoro GPU (WebGPU)";
    setLog(`Running ${label}…`);
    const t0 = performance.now();
    try {
      if (kind === "classic") {
        if (!classicTtsSupported()) {
          return {
            kind,
            label,
            ok: false,
            loadMs: null,
            speakMs: null,
            totalMs: Math.round(performance.now() - t0),
            detail: "speechSynthesis not available in this browser",
          };
        }
        const speakStart = performance.now();
        await speakWithClassic(sample, speed);
        const speakMs = Math.round(performance.now() - speakStart);
        return {
          kind,
          label,
          ok: true,
          loadMs: null,
          speakMs,
          totalMs: Math.round(performance.now() - t0),
          detail: "Browser speechSynthesis (no model load)",
        };
      }

      const device = kind === "kokoro-gpu" ? "gpu" : "cpu";
      const loaded = await loadKokoroFresh(device);
      const speakStart = performance.now();
      await speakWithKokoro(sample, { voice, speed, device: loaded.used });
      const speakMs = Math.round(performance.now() - speakStart);
      const fallback = loaded.requested !== loaded.used ? ` (fell back to ${loaded.used})` : "";
      return {
        kind,
        label,
        ok: true,
        loadMs: loaded.loadMs,
        speakMs,
        totalMs: Math.round(performance.now() - t0),
        detail: `requested ${loaded.requested}, used ${loaded.used}${fallback}; WebGPU ${loaded.webGpu ? "yes" : "no"}`,
      };
    } catch (err) {
      return {
        kind,
        label,
        ok: false,
        loadMs: null,
        speakMs: null,
        totalMs: Math.round(performance.now() - t0),
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  };

  const run = async (kind: DebugKind | "all") => {
    setBusy(kind);
    setResults([]);
    try {
      const order: DebugKind[] = kind === "all" ? ["classic", "kokoro-cpu", "kokoro-gpu"] : [kind];
      const next: DebugResult[] = [];
      for (const item of order) {
        const row = await runOne(item);
        next.push(row);
        setResults([...next]);
        setLog(row.ok ? `${row.label} done.` : `${row.label} failed: ${row.detail}`);
        await new Promise((r) => setTimeout(r, 250));
      }
      setLog("Debug run finished.");
    } finally {
      setBusy(null);
      // Leave model cache matching the last successful Kokoro run; clear if user only tested classic.
      if (kind === "classic") resetKokoroCache();
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-dashed border-amber-400/40 bg-amber-400/5 p-3" data-testid="audio-debug">
      <div>
        <h3 className="text-sm font-semibold text-amber-100">TTS debug — Classic / Kokoro CPU / Kokoro GPU</h3>
        <p className="text-[11px] text-text-muted mt-1">
          Compare Classic, Kokoro CPU, and Kokoro GPU on <span className="text-text-secondary">this browser / this PC</span>.
          Each Kokoro run cold-loads the model so timings stay fair.
        </p>
      </div>

      <div className="grid gap-2 text-[11px] sm:grid-cols-2">
        <div className="rounded-lg border border-border-subtle bg-elevated/50 px-3 py-2">
          WebGPU: <span className={gpu ? "text-emerald-300" : "text-amber-300"}>{gpu ? "available" : "not available"}</span>
          <div className="text-text-muted mt-1">
            secure context: {gpuInfo.secureContext ? "yes" : "no"} · navigator.gpu: {gpuInfo.hasNavigatorGpu ? "yes" : "no"}
          </div>
          <div className="text-text-muted break-all">origin: {gpuInfo.origin || "—"}</div>
        </div>
        <div className="rounded-lg border border-border-subtle bg-elevated/50 px-3 py-2">
          Classic TTS:{" "}
          <span className={classicTtsSupported() ? "text-emerald-300" : "text-amber-300"}>
            {classicTtsSupported() ? "available" : "not available"}
          </span>
        </div>
      </div>
      {!gpu && (
        <p className="text-[11px] text-amber-200 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2">
          {gpuInfo.hint}
          {!gpuInfo.secureContext && (
            <>
              {" "}
              Open Sync Rate with <span className="font-mono">https://</span> (dev server enables HTTPS by default).
              Accept the certificate warning once, then reload. No Edge insecure-origin flag needed.
            </>
          )}
        </p>
      )}

      <label className="block text-xs text-text-muted">
        Sample phrase
        <textarea
          className="mt-1 w-full min-h-[4.5rem] rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
          value={sample}
          onChange={(e) => setSample(e.target.value)}
          disabled={busy !== null}
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={busy !== null || !sample.trim()} onClick={() => void run("classic")} data-testid="audio-debug-classic">
          {busy === "classic" ? "Classic…" : "Run Classic"}
        </button>
        <button type="button" className={btn} disabled={busy !== null || !sample.trim()} onClick={() => void run("kokoro-cpu")} data-testid="audio-debug-kokoro-cpu">
          {busy === "kokoro-cpu" ? "Kokoro CPU…" : "Run Kokoro CPU"}
        </button>
        <button
          type="button"
          className={btn}
          disabled={busy !== null || !sample.trim()}
          onClick={() => void run("kokoro-gpu")}
          data-testid="audio-debug-kokoro-gpu"
          title={gpu ? "Cold-load WebGPU model, then speak" : "WebGPU missing — expect CPU fallback or failure"}
        >
          {busy === "kokoro-gpu" ? "Kokoro GPU…" : "Run Kokoro GPU"}
        </button>
        <button type="button" className={btnAccent} disabled={busy !== null || !sample.trim()} onClick={() => void run("all")} data-testid="audio-debug-all">
          {busy === "all" ? "Running all…" : "Run all three"}
        </button>
        <button type="button" className={btn} disabled={busy !== null} onClick={() => stopAll()}>
          Stop
        </button>
      </div>

      <p className="text-[11px] text-text-secondary" data-testid="audio-debug-log">{log}</p>

      {results.length > 0 && (
        <div className="overflow-auto rounded-lg border border-border-subtle">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-elevated/80 text-text-muted">
              <tr>
                <th className="px-2 py-1.5 font-medium">Engine</th>
                <th className="px-2 py-1.5 font-medium">Load</th>
                <th className="px-2 py-1.5 font-medium">Speak</th>
                <th className="px-2 py-1.5 font-medium">Total</th>
                <th className="px-2 py-1.5 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.kind} className="border-t border-border-subtle">
                  <td className="px-2 py-1.5 text-text-secondary">
                    {r.ok ? r.label : `${r.label} (failed)`}
                  </td>
                  <td className="px-2 py-1.5 font-mono">{r.loadMs == null ? "—" : `${r.loadMs} ms`}</td>
                  <td className="px-2 py-1.5 font-mono">{r.speakMs == null ? "—" : `${r.speakMs} ms`}</td>
                  <td className="px-2 py-1.5 font-mono">{r.totalMs} ms</td>
                  <td className="px-2 py-1.5 text-text-muted">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
