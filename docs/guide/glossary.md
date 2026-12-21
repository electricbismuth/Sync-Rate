# Glossary

Simple meanings for words you will see in Sync Rate.

| Word | Meaning |
|---|---|
| **Sidecar** | The helper program that runs on your computer and does the work behind the scenes (API on port 8787 by default). |
| **Dashboard** | The Sync Rate window you see in your web browser (port 5173 by default). |
| **Access token** | A shared password between the dashboard and the sidecar. You put it in the address as `?token=...`. |
| **Map** | A picture of one part of your project, such as Feature Trace, Flows, Architecture, Code Map, or UI. Maps are saved in the project's `.sync-rate/` folder. |
| **Node** | One item on a map, such as a file, function, feature, or step. |
| **Edge** | A line on a map that connects two nodes and shows a relationship, such as "calls". |
| **Feature** | One thing a user can do with the app, such as *Place a defender*. |
| **Touchpoint** | Where a feature starts: a screen, a command, or a job. |
| **Step** | One part of a feature or flow, in order. |
| **Coverage** | How much of the Feature Trace is backed up by code. "Missing" means something in the trace has no matching code yet. |
| **Lineage** | A trail that shows where a value comes from and where it goes through the code. |
| **Sync up** | The action that builds or refreshes the maps from your project. |
| **Code-first scan** | The first part of Sync up. Sync Rate reads the code itself and builds the Code Map. It uses no AI tokens. |
| **Agent** | The AI coding helper Sync Rate drives, such as Cursor, Claude Code, Codex, Gemini, or Antigravity. |
| **Agent phase** | A part of Sync up where the agent builds a map, such as Flows or Feature Trace. |
| **Ask** | The read-only agent mode for questions. |
| **Build** | The agent mode where changes are proposed, reviewed, and then written into the code. |
| **Proposal** | A change the agent suggests on the maps. It is not in the code until you accept it and press **Build code**. |
| **Accept / Reject** | Your answer to a proposal: keep it or throw it away. |
| **Build code** | Tells the agent to update the source code to match the accepted and edited maps. |
| **Token (AI)** | A small piece of text an AI model reads or writes. Agent work uses tokens; the code-first scan does not. |
| **Plugin** | An add-on folder under `plugins/` that adds its own tab. |
| **DuckDB** | The database where Sync Rate stores the maps for all your projects. |
