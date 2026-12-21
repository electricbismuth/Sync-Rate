# Screenshot walkthrough

A visual tour of the main steps in Sync Rate. The example project is a small **tower defense** game: ants defend against waves, with raid bosses every five waves. Red circles and numbered labels mark what to look at in each step.

> Screenshots come from the dashboard on main (Dec 2026) at 1440×900. Your layout can differ a little with other window sizes or themes.

## Before you start

- [ ] Sync Rate is installed and running ([Install](./01-install.md)).
- [ ] You opened the dashboard with your token, for example `https://127.0.0.1:5173/?token=dev-token`.
- [ ] You have a project folder to try, or you can follow along with the tower defense example.

**How to read this page:** each picture shows one step. The red circles and numbers point to the things to look at or click. Under each picture, the numbered list explains each circle.

## 1. Start the app and pick a project folder

![Start screen](../images/01-start.png)

Start the sidecar and dashboard (see [Install](./01-install.md)) and open the dashboard URL. If you set `SYNC_RATE_ACCESS_TOKEN`, add `?token=<your token>` to the URL the first time.
1. Type or paste the **absolute path** of your project folder.
2. Open **Sync options** to choose what Sync up builds.
3. Use **Open** if the folder already has maps (`.sync-rate/`), or **Sync up** to build them. **Create a new project** starts a blank one.

## 2. Choose Sync up options

![Sync options](../images/02-sync-options.png)

Code-first (Code Map) always runs first. It is deterministic and uses **no AI tokens**.
1. Pick the code scanner. The built-in **Sync Rate scanner** is the default.
2. Tick the agent maps you want: Flows, Feature Trace, Architecture, UI pages, Summaries, Guided tour. Leave them all unticked for a code-only sync.
3. Press **Sync up**.

## 3. Watch the code-first scan

![Sync running](../images/03-sync-running.png)

1. The status line shows progress. For this sample (7 files) it took a few seconds.

## 4. The Sync up tab

![Sync up tab](../images/04-sync-up-tab.png)

After the first sync the project opens on the **Sync up** tab.
1. You can come back to this tab at any time to run it again.
2. The **Code-first scan** result lists what it found (here: 7 files, 13 classes, 34 functions, 455 edges).
3. Tick the **agent phases** you want to add later. The agent and its permission (Read / Write / Full) are set on the right.
4. **Start Sync up** runs the ticked phases with the agent set in Settings.

## 5. Feature Trace overview

![Feature Trace](../images/05-feature-trace.png)

Opening a project that already has maps lands on **Feature Trace**.
1. The tab bar switches between maps: Feature Trace, Architecture, Flows, Code Map, UI, plugin tabs (API, Languages, Notes, Security), Sync up, Agent, Settings.
2. Counts and the **Coverage** badge show how many features, touchpoints and steps were found and what is missing.
3. Search features or filter by kind (UI, CLI, Job, Storage).
4. Each **feature card** is one thing a user can do, for example *Defeat the raid boss*.

## 6. Expand a feature and select touchpoints

![Expand and select](../images/06-expand-select.png)

1. Press **+** on a card to show its touchpoints (the screens, commands or jobs that start the feature).
2. Tick touchpoints (or whole features) to select them. Click a row to see its details.
3. The selection bar shows how many items are picked, with **Focus**, **Ask** and **Clear**.
4. The side pane shows details for the row you clicked: summary, files and functions.

## 7. Focus on the selection

![Focus view](../images/07-focus.png)

**Focus** shows only what you picked, as an ordered trace.
1. **Back** returns to all features.
2. The chain shows each step in order, from the touchpoint to the code that runs.
3. **Ask about this** opens the Ask dialog with this trace as context.

Below the chain, each step lists its files, Code Map nodes and functions, with buttons to jump into the code.

## 8. Ask about a trace

![Ask dialog](../images/08-ask-dialog.png)

1. Type your question.
2. The context box shows exactly what Sync Rate will send with it (feature, touchpoints, files, functions).
3. **Open in Ask chat** moves the question and context into the Agent tab. Nothing is sent yet.

## 9. Send it from Ask chat

![Ask chat](../images/09-ask-chat.png)

1. **Ask** mode is read-only: the agent can read the project but not change files. Use **Build** to make changes.
2. The question and trace context are in the input, ready to edit.
3. Press **Ask** to send. This needs an agent CLI set up in **Settings** (for example Cursor CLI with `agent login`).

## 10. Code Map

![Code Map](../images/10-code-map.png)

The **Code Map** is the deterministic graph from the code-first scan.
1. Search for any file, class or function.
2. Show or hide node kinds (file, class, function, variable).
3. Press **+** on a group to open the next level. Use **Expand next level** / **Collapse all** for the whole map.
4. Change the layout (left-right, top-down, dendrogram, alluvial) and zoom with the controls.

## 11. Architecture

![Architecture](../images/11-architecture.png)

1. The **Architecture** tab (an agent map) gives a plain-language view of the project.
2. Sections cover the project, its modules and layers.

## 12. Flows

![Flows](../images/12-flows.png)

1. The **Flows** tab (an agent map) shows domains, user flows and steps.
2. Open a domain node to see its flows, then a flow to see its steps.

## 13. Project menu

![Project menu](../images/13-project-menu.png)

1. Click the project name to open the project menu.
2. From here you can save, open the **Project Summary** or **Guided Tour**, and close the project.

## Where to go next

- Stuck? See [If something goes wrong](./troubleshooting.md).
- New words? See the [Glossary](./glossary.md).
- Using the agent? See [Use the Agent: Ask and Build](./08-agent-ask-build.md) and [Voice modes](./09-voice-modes.md).

---

Next: [Main menu bar](./04-menu-bar.md) · [Each view](./05-views.md) · [Side pane](./06-side-pane.md)
