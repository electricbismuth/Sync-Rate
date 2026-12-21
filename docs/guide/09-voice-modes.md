# 9. Voice modes

**In plain words:** Sync Rate can **read the agent's answers out loud**, and you can **talk to the agent** instead of typing.

## Before you start

- [ ] A project is open and the agent works ([Use the Agent](./08-agent-ask-build.md)).
- [ ] For talking: **Chrome or Edge**, and a microphone. Allow microphone access when the browser asks.

## The three audio settings

| Setting | What it does |
|---|---|
| **Audio off** | No microphone and no spoken replies. |
| **Playback** | The agent's replies are read out loud. Your microphone stays off. |
| **Mic on** | You speak to the agent, and it answers out loud. The microphone is muted while the agent talks. |

## Steps: have answers read aloud

1. Open the **Agent** tab or the **Agent** tab in the side pane. *You should see:* the audio bar with **Audio off**, **Playback**, **Mic off**, and **Audio settings**.
2. Press **Playback**.
3. Ask a question. *You should see:* "Agent speaking…" while the reply is read out.
4. Press **Playback** again (or **Audio off**) to stop.

## Steps: talk with the agent

1. Press **Mic off**. It changes to **Mic on**.
2. Speak your question. *You should see:* "Listening…" or "Hearing: …" with your words.
3. When you stop speaking, the question is sent, and the answer is read back to you.
4. Press **Mic on** again to turn the microphone off.

## Steps: change the voice

1. Press **Audio settings** (this opens **Settings**), or open **Settings** yourself.
2. Under **Agent audio**, choose:
   - **Mode:** Audio off, Playback, or Mic on.
   - **Voice engine:** **Classic TTS** (the browser's voice, faster, the default) or **Kokoro** (a local, higher-quality voice; a GPU is recommended).
   - For Kokoro: **CPU (WASM)** or **GPU (WebGPU)**, and a voice.
   - Speed.

## If something goes wrong

| Problem | What to try |
|---|---|
| **Mic off** is greyed out | Speech input needs Chrome or Edge. |
| The microphone does not hear you | Allow microphone access in the browser's site settings, and check your system microphone. |
| No sound | Check the computer volume and that the mode is **Playback** or **Mic on**. |
| Kokoro is slow | Switch to **Classic TTS**, or use **GPU (WebGPU)** if your computer has one. Kokoro needs the dashboard on HTTPS or localhost. |

## Next

- [Make your own plugin tab](./07-plugins-and-ai.md)
