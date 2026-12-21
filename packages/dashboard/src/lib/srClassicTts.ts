/**
 * Classic browser TTS (speechSynthesis) with rolling chunks: the first segment
 * starts immediately and later segments are queued so they play back-to-back
 * while Chrome's pause bug is watched for the whole session.
 */
import { chunkForTts, speakableText } from "./srAgentAudio";

let resumeTimer: ReturnType<typeof setInterval> | null = null;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;
let speakingSession = false;
let cancelled = false;
let pipelineId = 0;
const listeners = new Set<(speaking: boolean) => void>();

export function onClassicSpeaking(listener: (speaking: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setSpeaking(on: boolean): void {
  speakingSession = on;
  for (const listener of listeners) listener(on);
}

function clearTimers(): void {
  if (resumeTimer) {
    clearInterval(resumeTimer);
    resumeTimer = null;
  }
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
}

export function classicTtsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopClassicSpeech(): void {
  cancelled = true;
  pipelineId += 1;
  clearTimers();
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
  if (speakingSession) setSpeaking(false);
}

/** @deprecated use chunkForTts from srAgentAudio */
export function chunkForClassicTts(text: string, maxLen = 180): string[] {
  return chunkForTts(text, maxLen, maxLen);
}

/**
 * Queue more speech without cancelling what is already playing. Used while a
 * Build task streams status text so playback can start mid-run.
 */
export function enqueueClassicSpeech(text: string, speed: number): void {
  const clean = speakableText(text);
  if (!clean || !classicTtsSupported()) return;
  cancelled = false;
  setSpeaking(true);
  const rate = Math.min(1.8, Math.max(0.7, speed));
  for (const chunk of chunkForTts(clean, 180, 180)) {
    const utter = new SpeechSynthesisUtterance(chunk);
    utter.rate = rate;
    utter.onend = () => {
      try {
        if (!window.speechSynthesis?.speaking && !window.speechSynthesis?.pending && speakingSession) {
          setSpeaking(false);
        }
      } catch {
        /* ignore */
      }
    };
    utter.onerror = () => {
      try {
        if (!window.speechSynthesis?.speaking && !window.speechSynthesis?.pending && speakingSession) {
          setSpeaking(false);
        }
      } catch {
        /* ignore */
      }
    };
    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
      return;
    }
  }
}

export async function speakWithClassic(text: string, speed: number): Promise<void> {
  const clean = speakableText(text);
  if (!clean || !classicTtsSupported()) return;

  stopClassicSpeech();
  cancelled = false;
  const myId = pipelineId;
  setSpeaking(true);

  const chunks = chunkForTts(clean);
  if (!chunks.length) {
    setSpeaking(false);
    return;
  }

  try {
    await new Promise<void>((resolve) => {
      let remaining = chunks.length;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearTimers();
        resolve();
      };

      // Chrome often freezes speechSynthesis until pause/resume is poked.
      resumeTimer = setInterval(() => {
        try {
          if (!window.speechSynthesis.speaking) return;
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        } catch {
          /* ignore */
        }
      }, 9000);

      const totalChars = chunks.reduce((n, c) => n + c.length, 0);
      safetyTimer = setTimeout(done, Math.min(120_000, Math.max(5_000, totalChars * 80)));

      const rate = Math.min(1.8, Math.max(0.7, speed));
      // Queue every segment up front: first plays now, the rest roll in behind it.
      for (const chunk of chunks) {
        if (cancelled || myId !== pipelineId) {
          done();
          return;
        }
        const utter = new SpeechSynthesisUtterance(chunk);
        utter.rate = rate;
        utter.onend = () => {
          remaining -= 1;
          if (remaining <= 0 || cancelled || myId !== pipelineId) done();
        };
        utter.onerror = (event) => {
          const err = event.error;
          if (err === "interrupted" || err === "canceled") {
            done();
            return;
          }
          remaining -= 1;
          if (remaining <= 0) done();
        };
        try {
          window.speechSynthesis.resume();
          window.speechSynthesis.speak(utter);
        } catch {
          done();
          return;
        }
      }
    });
  } finally {
    clearTimers();
    if (myId === pipelineId) {
      try {
        if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        /* ignore */
      }
      if (speakingSession) setSpeaking(false);
    }
  }
}
