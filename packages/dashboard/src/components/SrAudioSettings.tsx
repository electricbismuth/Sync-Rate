import { useState } from "react";
import { DEFAULT_AUDIO_SETTINGS, KOKORO_VOICES, type AgentAudioMode, type AgentTtsDevice, type AgentTtsEngine } from "../lib/srAgentAudio";
import { resetKokoroCache, warmKokoro } from "../lib/srKokoro";
import { speechInputSupported } from "../lib/srSpeechInput";
import { useSyncRateStore } from "../syncRateStore";
import { btn } from "./SrTraceBits";
import SrAudioDebug from "./SrAudioDebug";

const MODES: Array<{ id: AgentAudioMode; label: string; blurb: string }> = [
  { id: "off", label: "Audio off", blurb: "No microphone and no spoken replies." },
  { id: "playback", label: "Playback", blurb: "TTS reads agent replies. Your mic stays off." },
  { id: "talk", label: "Mic on", blurb: "You speak to the agent; TTS answers. The mic mutes while the agent talks." },
];

/** Settings for classic / Kokoro TTS and mic speech recognition. */
export default function SrAudioSettings() {
  const audio = useSyncRateStore((s) => s.agentAudio);
  const setAgentAudio = useSyncRateStore((s) => s.setAgentAudio);
  const [showDebug, setShowDebug] = useState(false);

  return (
    <section className="space-y-3" data-testid="audio-settings">
      <div>
        <h3 className="text-sm font-semibold">Agent audio</h3>
        <p className="text-[11px] text-text-muted mt-1">
          Classic TTS is the default (browser speech, fast on modest machines). Kokoro is higher quality local speech and works best with a GPU.
          Quick switches live on the Agent pane.
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] uppercase tracking-wide text-text-muted">Mode</div>
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setAgentAudio({ mode: m.id })}
            className={`sr-btn w-full text-left rounded-lg border px-3 py-2 ${
              audio.mode === m.id
                ? "sr-choice-on border-accent bg-accent/20 text-accent ring-2 ring-accent/50"
                : "border-border-subtle text-text-secondary"
            }`}
            aria-pressed={audio.mode === m.id}
          >
            <div className="text-xs font-semibold">{m.label}</div>
            <div className="text-[11px] text-text-muted">{m.blurb}</div>
          </button>
        ))}
      </div>
      {!speechInputSupported() && (
        <p className="text-[11px] text-amber-300">Mic needs a browser with speech recognition (Chrome or Edge).</p>
      )}

      <div className="space-y-1.5">
        <div className="text-[11px] uppercase tracking-wide text-text-muted">Voice engine</div>
        {(
          [
            { id: "classic" as const, label: "Classic TTS", blurb: "Browser speechSynthesis. Fast when compute is limited. Default." },
            { id: "kokoro" as const, label: "Kokoro", blurb: "Local ONNX model. Higher quality; a GPU is recommended. Default voice: bm_lewis." },
          ] satisfies Array<{ id: AgentTtsEngine; label: string; blurb: string }>
        ).map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => {
              setAgentAudio({ engine: e.id });
              if (e.id === "kokoro") warmKokoro(audio.device);
            }}
            className={`sr-btn w-full text-left rounded-lg border px-3 py-2 ${
              audio.engine === e.id
                ? "sr-choice-on border-accent bg-accent/20 text-accent ring-2 ring-accent/50"
                : "border-border-subtle text-text-secondary"
            }`}
            aria-pressed={audio.engine === e.id}
            data-testid={`audio-engine-${e.id}`}
          >
            <div className="text-xs font-semibold">{e.label}</div>
            <div className="text-[11px] text-text-muted">{e.blurb}</div>
          </button>
        ))}
      </div>

      {audio.engine === "kokoro" && (
        <>
          <p className="text-[11px] text-amber-200/90 rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2">
            Kokoro downloads and runs a speech model in this browser. A GPU (WebGPU) is recommended; CPU/WASM works but can be slow.
            Opening the Agent pane preloads the model when Kokoro is selected.
          </p>
          <label className="block text-xs text-text-muted">
            Kokoro device
            <select
              className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
              value={audio.device}
              data-testid="audio-kokoro-device"
              onChange={(e) => {
                const device = e.target.value as AgentTtsDevice;
                resetKokoroCache();
                setAgentAudio({ device });
                warmKokoro(device);
              }}
            >
              <option value="gpu">GPU (WebGPU)</option>
              <option value="cpu">CPU (WASM)</option>
            </select>
          </label>
          <label className="block text-xs text-text-muted">
            Kokoro voice
            <select
              className="mt-1 w-full rounded-lg bg-elevated border border-border-subtle px-3 py-2 text-sm"
              value={audio.voice}
              data-testid="audio-kokoro-voice"
              onChange={(e) => setAgentAudio({ voice: e.target.value })}
            >
              {KOKORO_VOICES.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </label>
        </>
      )}

      <label className="block text-xs text-text-muted">
        Speed ({audio.speed.toFixed(2)}×)
        <input
          type="range"
          min={0.6}
          max={1.4}
          step={0.05}
          value={audio.speed}
          onChange={(e) => setAgentAudio({ speed: Number(e.target.value) })}
          className="mt-1 w-full"
        />
      </label>

      <button type="button" className={btn} onClick={() => setAgentAudio({ ...DEFAULT_AUDIO_SETTINGS })}>
        Reset audio defaults
      </button>

      <label className="flex items-center gap-2 text-xs text-text-secondary" data-testid="audio-debug-toggle">
        <input
          type="checkbox"
          checked={showDebug}
          onChange={(e) => setShowDebug(e.target.checked)}
        />
        TTS debug
      </label>
      {showDebug && <SrAudioDebug />}
    </section>
  );
}
