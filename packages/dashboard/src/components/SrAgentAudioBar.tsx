import { stopClassicSpeech } from "../lib/srClassicTts";
import { stopKokoroSpeech } from "../lib/srKokoro";
import { speechInputSupported } from "../lib/srSpeechInput";
import { useSyncRateStore } from "../syncRateStore";
import { btn, btnAccent } from "./SrTraceBits";

function stopSpeech(): void {
  stopKokoroSpeech();
  stopClassicSpeech();
}

/** Quick audio switches for the Agent pane: off, playback, and mic on/off. */
export default function SrAgentAudioBar() {
  const mode = useSyncRateStore((s) => s.agentAudio.mode);
  const speaking = useSyncRateStore((s) => s.agentSpeaking);
  const hearing = useSyncRateStore((s) => s.voiceHearing);
  const setAgentAudio = useSyncRateStore((s) => s.setAgentAudio);
  const setView = useSyncRateStore((s) => s.setView);
  const micOk = speechInputSupported();
  const micOn = mode === "talk";
  const playbackOn = mode === "playback" || mode === "talk";

  const active = `${btnAccent} sr-choice-on ring-2 ring-accent/50`;
  const idle = `${btn} opacity-80`;

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="agent-audio-bar">
      <button
        type="button"
        title="No speech in or out"
        onClick={() => {
          stopSpeech();
          setAgentAudio({ mode: "off" });
        }}
        className={mode === "off" ? active : idle}
        data-testid="agent-audio-off"
        aria-pressed={mode === "off"}
      >
        Audio off
      </button>
      <button
        type="button"
        title="Read agent replies out loud. Mic stays off unless Mic on is pressed."
        onClick={() => {
          if (mode === "playback") {
            stopSpeech();
            setAgentAudio({ mode: "off" });
          } else {
            setAgentAudio({ mode: "playback" });
          }
        }}
        className={playbackOn && !micOn ? active : idle}
        data-testid="agent-audio-playback"
        aria-pressed={mode === "playback"}
      >
        Playback
      </button>
      <button
        type="button"
        title={micOk ? "Speak to the agent. Mic mutes while the agent talks." : "Needs Chrome or Edge"}
        disabled={!micOk}
        onClick={() => {
          if (micOn) setAgentAudio({ mode: "playback" });
          else setAgentAudio({ mode: "talk" });
        }}
        className={micOn ? active : idle}
        data-testid="agent-audio-mic"
        aria-pressed={micOn}
      >
        {micOn ? "Mic on" : "Mic off"}
      </button>
      {speaking && (
        <span className="text-[11px] text-accent animate-pulse" data-testid="agent-audio-speaking">
          Agent speaking…
        </span>
      )}
      {!speaking && micOn && (
        <span className="text-[11px] text-text-muted" data-testid="agent-audio-listening">
          {hearing ? `Hearing: ${hearing}` : "Listening…"}
        </span>
      )}
      <button
        type="button"
        className={`${btn} ml-auto`}
        title="Open Settings for TTS engine, voice, and device"
        onClick={() => setView("settings")}
        data-testid="agent-audio-settings"
      >
        Audio settings
      </button>
    </div>
  );
}
