/**
 * Agent audio modes:
 * - off: silence
 * - playback: TTS reads finished agent replies (no mic)
 * - talk: mic → ask agent → TTS speaks; mic is muted while the agent talks
 *
 * Engines:
 * - classic: browser speechSynthesis (default, faster on constrained machines)
 * - kokoro: local ONNX model (GPU recommended)
 */
export type AgentAudioMode = "off" | "playback" | "talk";
export type AgentTtsEngine = "classic" | "kokoro";
export type AgentTtsDevice = "cpu" | "gpu";

export interface AgentAudioSettings {
  mode: AgentAudioMode;
  engine: AgentTtsEngine;
  /** Kokoro compute device. Ignored for classic TTS. */
  device: AgentTtsDevice;
  voice: string;
  speed: number;
}

/** Static Kokoro voice ids (from kokoro-js VOICES). */
export const KOKORO_VOICES = [
  "af_heart",
  "af_alloy",
  "af_aoede",
  "af_bella",
  "af_jessica",
  "af_kore",
  "af_nicole",
  "af_nova",
  "af_river",
  "af_sarah",
  "af_sky",
  "am_adam",
  "am_echo",
  "am_eric",
  "am_fenrir",
  "am_liam",
  "am_michael",
  "am_onyx",
  "am_puck",
  "am_santa",
  "bf_alice",
  "bf_emma",
  "bf_isabella",
  "bf_lily",
  "bm_daniel",
  "bm_fable",
  "bm_george",
  "bm_lewis",
] as const;

export const DEFAULT_AUDIO_SETTINGS: AgentAudioSettings = {
  mode: "off",
  engine: "classic",
  device: "gpu",
  voice: "bm_lewis",
  speed: 1,
};

const STORAGE_KEY = "sync-rate.agent-audio";

export function readAudioSettings(): AgentAudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AgentAudioSettings> & { preferWebGpu?: boolean };
    const mode = parsed.mode === "playback" || parsed.mode === "talk" || parsed.mode === "off" ? parsed.mode : "off";
    const engine = parsed.engine === "kokoro" || parsed.engine === "classic" ? parsed.engine : "classic";
    const device =
      parsed.device === "cpu" || parsed.device === "gpu"
        ? parsed.device
        : parsed.preferWebGpu === false
          ? "cpu"
          : "gpu";
    return {
      ...DEFAULT_AUDIO_SETTINGS,
      ...parsed,
      mode,
      engine,
      device,
      speed: typeof parsed.speed === "number" && parsed.speed > 0 ? parsed.speed : 1,
      voice: typeof parsed.voice === "string" && parsed.voice ? parsed.voice : DEFAULT_AUDIO_SETTINGS.voice,
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function writeAudioSettings(settings: AgentAudioSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable */
  }
}

/** Strip ask chips and heavy markup so TTS reads plain words. */
export function speakableText(raw: string): string {
  return raw
    .replace(/\[\[(node|code|query):[^\]|]+\|([^\]]+)\]\]/g, "$2")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_#>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Index just past the last complete sentence end (. ? !) in `text`.
 * Skips decimals like 3.14. Returns -1 when nothing is ready to speak yet.
 */
export function lastCompleteSentenceEnd(text: string): number {
  const cleaned = text.replace(/\s+/g, " ").trimStart();
  let end = -1;
  for (let i = 0; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (c !== "." && c !== "!" && c !== "?") continue;
    const prev = cleaned[i - 1];
    const next = cleaned[i + 1];
    if (!prev || !/[A-Za-z0-9)"'`”’]/.test(prev)) continue;
    if (/\d/.test(prev) && next && /\d/.test(next)) continue;
    if (next !== undefined && !/\s/.test(next)) continue;
    end = i + 1;
  }
  return end;
}

/**
 * Pull leading complete sentences from a growing speech buffer.
 * While streaming, holds a trailing fragment until it ends with . ? or !
 */
export function pullCompleteSentences(buffer: string): { ready: string; held: string } {
  const cleaned = buffer.replace(/\s+/g, " ").trim();
  if (!cleaned) return { ready: "", held: "" };
  const end = lastCompleteSentenceEnd(cleaned);
  if (end < 0) return { ready: "", held: cleaned };
  return {
    ready: cleaned.slice(0, end).trim(),
    held: cleaned.slice(end).trimStart(),
  };
}

/**
 * Split speakable text for rolling TTS. Prefers sentence ends, then clauses,
 * then spaces — so queued audio still finishes whole sentences when possible.
 * The first chunk uses `firstMaxLen` so playback can start sooner.
 */
export function chunkForTts(text: string, maxLen = 180, firstMaxLen = 110): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts: string[] = [];
  let rest = cleaned;
  let limit = Math.max(40, firstMaxLen);
  while (rest.length > limit) {
    const window = rest.slice(0, limit + 1);
    const sentenceCut = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("? "),
      window.lastIndexOf("! "),
    );
    const clauseCut = Math.max(window.lastIndexOf("; "), window.lastIndexOf(", "));
    const spaceCut = window.lastIndexOf(" ");
    let cut = sentenceCut;
    if (cut < Math.floor(limit * 0.35)) cut = clauseCut;
    if (cut < Math.floor(limit * 0.35)) cut = spaceCut;
    if (cut < Math.floor(limit * 0.35)) cut = limit;
    else cut += 1;
    const raw = rest.slice(0, cut);
    const take = raw.trim();
    if (!take) break;
    parts.push(take);
    rest = rest.slice(raw.length).trim();
    limit = Math.max(40, maxLen);
  }
  if (rest) parts.push(rest);
  return parts;
}
