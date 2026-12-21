# 8. Use the Agent: Ask and Build

**In plain words:** the **Agent** is the AI helper inside Sync Rate. In **Ask** mode it answers questions about your project and never changes files. In **Build** mode it plans changes on the maps first, you approve them, and then it changes the code.

## Before you start

- [ ] A project is open.
- [ ] One agent CLI is installed and signed in. Pick the one you use:

| Agent | Command to check it is installed | How to sign in |
|---|---|---|
| Cursor CLI | `agent --version` | `agent login` |
| Claude Code CLI | `claude --version` | `claude auth login` |
| ChatGPT (Codex CLI) | `codex --version` | `codex login` |
| Gemini CLI | `gemini --version` | Run `gemini` once and sign in |
| Antigravity CLI | `agy --version` | Run `agy` once and sign in |

- [ ] In Sync Rate, open **Settings → Agent**, choose the **Platform**, pick a model, and set the **Default permission** (Read / plan only, Write (recommended), or Full access).

The first time you open Sync Rate, the start screen shows a short **Set up an AI coding CLI** reminder until you dismiss it (it comes back if no CLI is installed).

**Permission notes (Write vs Full):**

| Platform | Write (recommended) | Full access |
|---|---|---|
| Antigravity | `--dangerously-skip-permissions` (needed so writes under `.sync-rate/` work headlessly) | `--dangerously-skip-permissions` |
| Claude Code | `--permission-mode auto` | `bypassPermissions` |
| Codex | `workspace-write` sandbox (local commands OK; network may still ask) | `danger-full-access` |
| Gemini | `auto_edit` (file edits only — shell still needs approval) | `yolo` |
| Cursor | default workspace trust | `--force` + sandbox disabled |

If an agent run stops waiting for approval, switch that run (or Settings) to **Full access**.

## Ask: get answers

1. Click **Agent** in the top bar, then click **Ask**. (You can also use the **Agent** tab in the side pane.)
2. Type your question in the box at the bottom, for example *"How does the game decide when a boss appears?"*
3. Press **Ask**.

![Ask chat](../images/09-ask-chat.png)

**You should see:** the agent's answer. It can include small links (chips):
- a **query** chip shows the Code Map nodes that answer your question,
- a **node** chip jumps to a mapped file or node,
- a **code** chip opens the source at that line.

Ask mode is always read-only, so it is safe to ask anything about your project.

### Ask about a Feature Trace selection

1. In **Feature Trace**, tick the features or touchpoints you care about.
2. Press **Focus**, then **Ask about this** (or press **Ask** in the selection bar).
3. Type your question and press **Open in Ask chat**.

![Ask dialog](../images/08-ask-dialog.png)

**You should see:** the Ask chat with your question and the trace context filled in. Edit it if you like, then press **Ask**.

## Build: propose, review, then build

1. Click **Agent**, then **Build**. *You should see:* **Build mode** with a text box.
2. Describe the change, for example *"add a settings page with a dark mode switch."*
3. Under **Maps the agent may change**, tick the maps the agent may edit (Code Map, Flows, Architecture, Feature Trace, UI).
4. Choose **Plan** (a deeper blueprint) or **Quick** (a small, focused proposal).
5. Press **Propose changes**. *You should see:* "The agent is planning…". When it finishes, the proposals are listed under **Proposed**, and marked on the maps: green is added, red is removed, orange is changed.
6. Review them. Press **Walkthrough** to step through them one by one. Press **Accept** or **Reject** for each, or **Accept all** / **Reject all**.
7. Accepted changes, and edits you made yourself, are listed as waiting for build. Press **Discard** to undo one of them on the map.
8. Press **Build code**. *You should see:* "The agent is updating the code…". The agent changes the source so it matches the maps.
9. Run **Sync up** afterwards to refresh the maps from the new code.

The changes button in the top bar (for example *"11 proposed · 5 waiting for build"*) opens Build mode so you can review at any time.

> **Think and build** is a shortcut: the agent plans the map changes, accepts them, and updates the code right away. Use **Propose changes** instead when you want to review first.

## If something goes wrong

| Problem | What to try |
|---|---|
| The agent does not answer, or an error says it is not installed | Install and sign in to the CLI, then check **Settings → Agent**. Settings shows if a platform is "not installed". |
| **Ask** or **Propose changes** is greyed out | Type something in the box first. For proposals, tick at least one map. |
| **Build code** is greyed out | There is nothing waiting for build. Accept a proposal first. |
| The proposal is not what you wanted | **Reject** it, explain more clearly, and propose again. |
| It takes a long time | Agent runs can take minutes. Press **Stop** to cancel. |

## Next

- [Voice modes](./09-voice-modes.md)
- [Create a new program](./02-create-a-program.md)
