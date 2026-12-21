/**
 * Browser speech recognition for talk mode. Call setMicMuted(true) while the
 * agent is speaking so the mic does not hear Kokoro and loop.
 */

type SpeechRec = SpeechRecognition;

let recognition: SpeechRec | null = null;
let muted = false;
let wanted = false;
let onFinal: ((text: string) => void) | null = null;
let onPartial: ((text: string) => void) | null = null;
let onError: ((message: string) => void) | null = null;

function SpeechRecognitionCtor(): (new () => SpeechRec) | null {
  const w = window as Window & {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechInputSupported(): boolean {
  return Boolean(SpeechRecognitionCtor());
}

export function setMicMuted(next: boolean): void {
  muted = next;
  if (muted) {
    try {
      recognition?.stop();
    } catch {
      /* ignore */
    }
  } else if (wanted) {
    startListening();
  }
}

export function configureSpeechInput(handlers: {
  onFinal?: (text: string) => void;
  onPartial?: (text: string) => void;
  onError?: (message: string) => void;
}): void {
  onFinal = handlers.onFinal ?? null;
  onPartial = handlers.onPartial ?? null;
  onError = handlers.onError ?? null;
}

export function startListening(): void {
  wanted = true;
  if (muted) return;
  const Ctor = SpeechRecognitionCtor();
  if (!Ctor) {
    onError?.("This browser does not support speech recognition. Try Chrome or Edge.");
    return;
  }
  if (!recognition) {
    recognition = new Ctor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript ?? "";
        if (event.results[i].isFinal) finalText += piece;
        else interim += piece;
      }
      if (interim) onPartial?.(interim);
      if (finalText.trim()) onFinal?.(finalText.trim());
    };
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      onError?.(event.message || event.error || "Mic error");
    };
    recognition.onend = () => {
      if (wanted && !muted) {
        try {
          recognition?.start();
        } catch {
          /* already started */
        }
      }
    };
  }
  try {
    recognition.start();
  } catch {
    /* already started */
  }
}

export function stopListening(): void {
  wanted = false;
  try {
    recognition?.stop();
  } catch {
    /* ignore */
  }
}
