/**
 * Lazy Kokoro TTS with a rolling pipeline: synthesize a short first segment,
 * start playback, and generate the next segment while the current one plays.
 */
import type { KokoroTTS } from "kokoro-js";
import type { AgentAudioSettings } from "./srAgentAudio";
import { chunkForTts, KOKORO_VOICES, speakableText } from "./srAgentAudio";

let ttsPromise: Promise<KokoroTTS> | null = null;
let loadedDevice: AgentAudioSettings["device"] | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let audioCtx: AudioContext | null = null;
let cancelled = false;
let pipelineId = 0;
/** Extra chunks appended while a Build task streams text. */
let streamQueue: string[] = [];
let streamPumping = false;
let streamSettings: Pick<AgentAudioSettings, "voice" | "speed" | "device"> | null = null;

const listeners = new Set<(speaking: boolean) => void>();

export function webGpuAvailable(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

/** Why navigator.gpu may be missing even when edge://gpu says WebGPU works. */
export function webGpuProbe(): {
  available: boolean;
  secureContext: boolean;
  hasNavigatorGpu: boolean;
  origin: string;
  hint: string;
} {
  const secureContext = typeof window !== "undefined" && window.isSecureContext;
  const hasNavigatorGpu = typeof navigator !== "undefined" && "gpu" in navigator;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  let hint = "WebGPU is ready in this tab.";
  if (!secureContext) {
    hint =
      "This page is not a secure context. Use the HTTPS dev URL (https://…:5173) so WebGPU works. If you forced HTTP with SYNC_RATE_DASHBOARD_HTTP=1, switch back to HTTPS.";
  } else if (!hasNavigatorGpu) {
    hint = "Secure context is OK, but navigator.gpu is still missing. Check edge://flags for WebGPU and restart Edge.";
  }
  return { available: hasNavigatorGpu, secureContext, hasNavigatorGpu, origin, hint };
}

export function kokoroLoadedDevice(): AgentAudioSettings["device"] | null {
  return loadedDevice;
}

export function onKokoroSpeaking(listener: (speaking: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setSpeaking(on: boolean): void {
  for (const listener of listeners) listener(on);
}

async function loadTts(device: AgentAudioSettings["device"]): Promise<KokoroTTS> {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      const { KokoroTTS: KokoroCtor } = await import("kokoro-js");
      const wantGpu = device === "gpu" && webGpuAvailable();
      try {
        const tts = await KokoroCtor.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
          dtype: wantGpu ? "fp32" : "q8",
          device: wantGpu ? "webgpu" : "wasm",
        });
        loadedDevice = wantGpu ? "gpu" : "cpu";
        return tts;
      } catch {
        const tts = await KokoroCtor.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
          dtype: "q8",
          device: "wasm",
        });
        loadedDevice = "cpu";
        return tts;
      }
    })();
  }
  return ttsPromise;
}

/** Cold-load Kokoro for debug timing. Always resets the cached model first. */
export async function loadKokoroFresh(device: AgentAudioSettings["device"]): Promise<{
  loadMs: number;
  requested: AgentAudioSettings["device"];
  used: AgentAudioSettings["device"];
  webGpu: boolean;
}> {
  resetKokoroCache();
  const webGpu = webGpuAvailable();
  const t0 = performance.now();
  await loadTts(device);
  return {
    loadMs: Math.round(performance.now() - t0),
    requested: device,
    used: loadedDevice ?? (device === "gpu" && webGpu ? "gpu" : "cpu"),
    webGpu,
  };
}

export async function listKokoroVoices(device: AgentAudioSettings["device"]): Promise<string[]> {
  const tts = await loadTts(device);
  if (typeof tts.list_voices === "function") {
    const listed = tts.list_voices() as unknown;
    if (Array.isArray(listed)) return listed.map(String);
    if (listed && typeof listed === "object") return Object.keys(listed as Record<string, unknown>);
  }
  if (tts.voices && typeof tts.voices === "object") return Object.keys(tts.voices);
  return [...KOKORO_VOICES];
}

export function stopKokoroSpeech(): void {
  cancelled = true;
  pipelineId += 1;
  streamQueue = [];
  streamPumping = false;
  streamSettings = null;
  try {
    currentSource?.stop();
  } catch {
    /* already stopped */
  }
  currentSource = null;
  setSpeaking(false);
}

async function pumpKokoroStream(myId: number): Promise<void> {
  if (streamPumping) return;
  streamPumping = true;
  setSpeaking(true);
  try {
    while (!cancelled && myId === pipelineId) {
      const next = streamQueue.shift();
      if (!next || !streamSettings) break;
      const tts = await loadTts(streamSettings.device);
      if (cancelled || myId !== pipelineId) break;
      const clip = await synthesizeChunk(tts, next, streamSettings);
      if (!clip || cancelled || myId !== pipelineId) break;
      await playClip(clip);
    }
  } finally {
    streamPumping = false;
    if (myId === pipelineId && streamQueue.length && !cancelled) {
      void pumpKokoroStream(myId);
      return;
    }
    if (myId === pipelineId && !streamQueue.length) setSpeaking(false);
  }
}

/** Queue speech without cancelling playback — for Build streaming status text. */
export function enqueueKokoroSpeech(
  text: string,
  settings: Pick<AgentAudioSettings, "voice" | "speed" | "device">,
): void {
  const clean = speakableText(text);
  if (!clean) return;
  cancelled = false;
  streamSettings = settings;
  streamQueue.push(...chunkForTts(clean, 160, 160));
  void pumpKokoroStream(pipelineId);
}

type PcmClip = { samples: Float32Array; rate: number };

async function synthesizeChunk(
  tts: KokoroTTS,
  text: string,
  settings: Pick<AgentAudioSettings, "voice" | "speed">,
): Promise<PcmClip | null> {
  if (!text.trim() || cancelled) return null;
  const result = await tts.generate(text, { voice: settings.voice as "af_heart", speed: settings.speed });
  if (cancelled) return null;
  return { samples: result.audio, rate: result.sampling_rate };
}

function playClip(clip: PcmClip): Promise<void> {
  return new Promise((resolve, reject) => {
    if (cancelled) {
      resolve();
      return;
    }
    const ctx = audioCtx ?? new AudioContext();
    audioCtx = ctx;
    const start = () => {
      try {
        const buffer = ctx.createBuffer(1, clip.samples.length, clip.rate);
        buffer.getChannelData(0).set(clip.samples);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        currentSource = source;
        source.onended = () => {
          if (currentSource === source) currentSource = null;
          resolve();
        };
        source.start();
      } catch (err) {
        reject(err);
      }
    };
    if (ctx.state === "suspended") {
      void ctx.resume().then(start).catch(reject);
    } else {
      start();
    }
  });
}

export async function speakWithKokoro(
  text: string,
  settings: Pick<AgentAudioSettings, "voice" | "speed" | "device">,
): Promise<void> {
  const clean = speakableText(text);
  if (!clean) return;
  stopKokoroSpeech();
  cancelled = false;
  const myId = pipelineId;
  setSpeaking(true);
  try {
    const tts = await loadTts(settings.device);
    if (cancelled || myId !== pipelineId) return;
    const chunks = chunkForTts(clean, 160, 90);
    if (!chunks.length) return;

    // Prefetch segment 0, then while each clip plays, synthesize the next.
    let nextClip = synthesizeChunk(tts, chunks[0], settings);
    for (let i = 0; i < chunks.length; i++) {
      if (cancelled || myId !== pipelineId) return;
      const clip = await nextClip;
      if (!clip || cancelled || myId !== pipelineId) return;
      if (i + 1 < chunks.length) {
        nextClip = synthesizeChunk(tts, chunks[i + 1], settings);
      }
      await playClip(clip);
    }
  } finally {
    if (myId === pipelineId) {
      currentSource = null;
      setSpeaking(false);
    }
  }
}

/** Drop a cached model so the next load honors a new CPU/GPU choice. */
export function resetKokoroCache(): void {
  ttsPromise = null;
  loadedDevice = null;
}

export function warmKokoro(device: AgentAudioSettings["device"]): void {
  void loadTts(device).catch(() => {
    ttsPromise = null;
  });
}
