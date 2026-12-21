import { useEffect, useRef } from "react";
import { useSyncRateStore } from "../syncRateStore";
import { enqueueClassicSpeech, speakWithClassic, stopClassicSpeech, onClassicSpeaking } from "./srClassicTts";
import { enqueueKokoroSpeech, onKokoroSpeaking, speakWithKokoro, stopKokoroSpeech, warmKokoro } from "./srKokoro";
import {
  configureSpeechInput,
  setMicMuted,
  speechInputSupported,
  startListening,
  stopListening,
} from "./srSpeechInput";
import type { AgentTtsDevice, AgentTtsEngine } from "./srAgentAudio";
import { pullCompleteSentences, speakableText } from "./srAgentAudio";
import { startAsk, type BuildTaskInfo } from "./syncRateApi";

function stopAllSpeech(): void {
  stopKokoroSpeech();
  stopClassicSpeech();
}

/** Survives Agent pane remounts (Ask map nav / Settings). Only set when speak actually starts. */
let lastSpokenKey: string | null = null;
/** Tracks Ask turn ids across remounts so turnId → null still triggers playback. */
let trackedTurnId: string | null = null;
/** Build task id that was running — flush held speech when it leaves running. */
let trackedBuildRunningId: string | null = null;
let lastBuildSpokenKey: string | null = null;
/** Build task currently being streamed to TTS. */
let buildStreamTaskId: string | null = null;
/** How many chars of speakableText(task.text) have already been spoken as complete sentences. */
let buildStreamSpokenChars = 0;
/** True once at least one complete sentence was enqueued for this build task. */
let buildStreamDidSpeak = false;

function replyKey(lines: Array<{ role: string; text: string }>, engine: string): string | null {
  const last = lines[lines.length - 1];
  if (!last || last.role !== "assistant" || !last.text.trim()) return null;
  return `${lines.length}:${last.text.length}:${last.text.slice(0, 48)}:${engine}`;
}

function buildSpeechText(task: BuildTaskInfo): string {
  if (task.status === "failed") return task.error?.trim() || "The build failed.";
  if (task.status === "stopped") return "Build stopped.";
  const reply = task.text?.trim();
  if (reply) return reply.length > 1400 ? `${reply.slice(0, 1400)}…` : reply;
  return task.message?.trim() || (task.kind === "propose" ? "Proposal ready." : "Build finished.");
}

function speakText(
  text: string,
  opts: { engine: AgentTtsEngine; voice: string; speed: number; device: AgentTtsDevice },
): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  const speak =
    opts.engine === "kokoro"
      ? speakWithKokoro(trimmed, { voice: opts.voice, speed: opts.speed, device: opts.device })
      : speakWithClassic(trimmed, opts.speed);
  void speak.catch((err) => {
    useSyncRateStore.getState().setAskChat({
      error: err instanceof Error ? err.message : `TTS could not speak: ${String(err)}`,
    });
  });
}

function enqueueText(
  text: string,
  opts: { engine: AgentTtsEngine; voice: string; speed: number; device: AgentTtsDevice },
): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  if (opts.engine === "kokoro") {
    enqueueKokoroSpeech(trimmed, { voice: opts.voice, speed: opts.speed, device: opts.device });
  } else {
    enqueueClassicSpeech(trimmed, opts.speed);
  }
}

function resetBuildStream(): void {
  buildStreamTaskId = null;
  buildStreamSpokenChars = 0;
  buildStreamDidSpeak = false;
}

/**
 * Drives TTS playback and (when mic is on) recognition. Mutes the mic whenever
 * the agent is speaking so the speakers do not feed back into recognition.
 * Mount this once at the shell so Ask map navigation cannot tear it down.
 */
export function useAgentAudio(): void {
  const mode = useSyncRateStore((s) => s.agentAudio.mode);
  const engine = useSyncRateStore((s) => s.agentAudio.engine);
  const voice = useSyncRateStore((s) => s.agentAudio.voice);
  const speed = useSyncRateStore((s) => s.agentAudio.speed);
  const device = useSyncRateStore((s) => s.agentAudio.device);
  const lines = useSyncRateStore((s) => s.askChat.lines);
  const turnId = useSyncRateStore((s) => s.askChat.turnId);
  const buildTask = useSyncRateStore((s) => s.buildTask);
  const session = useSyncRateStore((s) => s.session);
  const setAskChat = useSyncRateStore((s) => s.setAskChat);
  const setAgentSpeaking = useSyncRateStore((s) => s.setAgentSpeaking);
  const setVoiceHearing = useSyncRateStore((s) => s.setVoiceHearing);
  const setAgentAudio = useSyncRateStore((s) => s.setAgentAudio);
  const speakingRef = useRef(false);

  useEffect(() => {
    const onSpeak = (on: boolean) => {
      speakingRef.current = on;
      setAgentSpeaking(on);
      window.setTimeout(() => setMicMuted(on), 0);
    };
    const offK = onKokoroSpeaking(onSpeak);
    const offC = onClassicSpeaking(onSpeak);
    return () => {
      offK();
      offC();
      // Do not stopAllSpeech here — Ask navigation used to remount the Agent
      // panel and cancel playback mid-reply. Shell-level mount should stay put.
    };
  }, [setAgentSpeaking]);

  useEffect(() => {
    if (mode === "off") {
      stopAllSpeech();
      stopListening();
      setVoiceHearing(null);
      setMicMuted(false);
    }
  }, [mode, setVoiceHearing]);

  // Keep the model warm whenever Kokoro is selected (even if audio mode is Off).
  useEffect(() => {
    if (engine === "kokoro") warmKokoro(device);
  }, [engine, device]);

  // Speak when an Ask turn finishes. Module-level trackedTurnId survives remounts
  // so Code Map navigation cannot swallow the turnId → null edge.
  useEffect(() => {
    const prev = trackedTurnId;
    trackedTurnId = turnId;
    if (mode === "off" || !session) return;
    const finished = Boolean(prev && !turnId);
    if (!finished) return;
    const key = replyKey(lines, engine);
    if (!key || key === lastSpokenKey) return;
    lastSpokenKey = key;
    speakText(lines[lines.length - 1]?.text ?? "", { engine, voice, speed, device });
  }, [lines, turnId, mode, engine, voice, speed, device, session]);

  // While a Build task runs, speak only complete sentences (. ? !) — never a mid-sentence fragment.
  useEffect(() => {
    const task = buildTask;
    if (!task || task.status !== "running" || mode === "off" || !session) return;
    if (buildStreamTaskId !== task.id) {
      buildStreamTaskId = task.id;
      buildStreamSpokenChars = 0;
      buildStreamDidSpeak = false;
    }
    const clean = speakableText(task.text ?? "");
    if (clean.length <= buildStreamSpokenChars) return;
    const unsoken = clean.slice(buildStreamSpokenChars);
    const { ready, held } = pullCompleteSentences(unsoken);
    if (!ready) {
      // Keep waiting until the fragment ends with . ? or !
      return;
    }
    buildStreamSpokenChars = clean.length - held.length;
    buildStreamDidSpeak = true;
    enqueueText(ready, { engine, voice, speed, device });
  }, [buildTask, mode, engine, voice, speed, device, session]);

  // When Build finishes, enqueue the final held fragment so the last sentence completes
  // without cancelling speech already in progress.
  useEffect(() => {
    const task = buildTask;
    if (!task) {
      trackedBuildRunningId = null;
      return;
    }
    if (task.status === "running") {
      trackedBuildRunningId = task.id;
      return;
    }
    if (mode === "off" || !session) return;
    if (trackedBuildRunningId !== task.id) return;
    trackedBuildRunningId = null;
    if (task.status !== "done" && task.status !== "failed" && task.status !== "stopped") return;
    const key = `${task.id}:${task.status}:${engine}`;
    if (key === lastBuildSpokenKey) return;
    lastBuildSpokenKey = key;

    const opts = { engine, voice, speed, device };
    const streamedThisTask = buildStreamTaskId === task.id;
    const alreadySpoken = streamedThisTask ? buildStreamSpokenChars : 0;
    const didSpeak = streamedThisTask && buildStreamDidSpeak;
    resetBuildStream();

    if (task.status === "failed" || task.status === "stopped") {
      // Stop interrupts the queue; replace with a short complete status sentence.
      speakText(buildSpeechText(task), opts);
      return;
    }

    if (didSpeak || alreadySpoken > 0) {
      const clean = speakableText(task.text ?? "");
      const remainder = clean.slice(alreadySpoken).trim();
      // Final fragment may lack trailing punctuation — still speak it as the closing sentence.
      if (remainder) enqueueText(remainder, opts);
      else if (task.message?.trim()) {
        const note = task.message.trim();
        enqueueText(/[.!?]$/.test(note) ? note : `${note}.`, opts);
      }
      return;
    }

    speakText(buildSpeechText(task), opts);
  }, [buildTask, mode, engine, voice, speed, device, session]);

  // Mic on: listen when idle, send finals as Ask messages.
  useEffect(() => {
    if (mode !== "talk" || !session) {
      stopListening();
      setVoiceHearing(null);
      return;
    }
    if (!speechInputSupported()) {
      setAskChat({ error: "Mic needs Chrome or Edge speech recognition." });
      setAgentAudio({ mode: "playback" });
      return;
    }
    configureSpeechInput({
      onPartial: (text) => setVoiceHearing(text),
      onFinal: (text) => {
        setVoiceHearing(null);
        if (speakingRef.current || useSyncRateStore.getState().askChat.turnId) return;
        const store = useSyncRateStore.getState();
        if (!store.session || !text.trim()) return;
        const history = store.askChat.lines.map((l) => ({ role: l.role, text: l.text }));
        store.setAskChat({
          draft: "",
          error: null,
          lines: [...store.askChat.lines, { role: "user", text }, { role: "assistant", text: "" }],
        });
        void startAsk({ path: store.session.projectPath, message: text, history })
          .then((turn) => store.setAskChat({ turnId: turn.id }))
          .catch((err) => store.setAskChat({ error: err instanceof Error ? err.message : String(err) }));
      },
      onError: (message) => setAskChat({ error: message }),
    });
    if (!speakingRef.current) {
      setMicMuted(false);
      startListening();
    }
    return () => {
      stopListening();
      setVoiceHearing(null);
    };
  }, [mode, session?.projectPath, session, setAskChat, setAgentAudio, setVoiceHearing]);
}
