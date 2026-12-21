# Run Sync up

**In plain words:** **Sync up** reads your project and builds or refreshes its maps. The first part always reads the code directly. After that, an AI agent can add the maps that need judgment, if you ask for them.

## Before you start

- [ ] A project is open, or you are on the start screen with a folder path typed in.
- [ ] *Optional:* an agent CLI set up in **Settings → Agent**, for the agent phases.

## The two kinds of phases

| Phase | Who does it | Uses AI tokens? |
|---|---|---|
| **Code-first** | Sync Rate's own scanner | No. Always runs first. Builds the inventory and the **Code Map**. |
| **Agent phases** | Your AI agent | Yes. Only the ones you tick: Flows, Feature Trace, Architecture, UI pages, Summaries, Guided tour, and any plugin phases. |

## Steps from the Sync up tab

### Step 1. Open the **Sync up** tab

Click **Sync up** in the top bar.

![Sync up tab](../images/04-sync-up-tab.png)

**You should see:** the results of the last code-first scan (if there was one), a list of **Agent phases** with tick boxes, and a **Start Sync up** button.

### Step 2. Pick the code scanner

Under **Code scan**, choose **Sync Rate scanner** (the default) or **Tree-sitter** (experimental).

### Step 3. Tick the agent phases you want

Tick only what you need. Each agent phase takes time and uses your agent's tokens.

### Step 4. Check the agent's access

Next to the phases, you can choose how much the agent is allowed to do: **Read / plan only**, **Write (recommended)**, or **Full access**.

### Step 5. Press **Start Sync up**

**You should see:** progress for each phase. Press **Stop** if you need to stop it. When it finishes, open the views to see the new maps.

## Steps from the start screen

On the start screen, type the project path, open **Sync options**, pick the scanner and agent maps, and press **Sync up**. See [Open an existing project](./03-open-existing.md).

## If something goes wrong

| Problem | What to try |
|---|---|
| Only the Code Map was built | No agent phases were ticked, or the agent could not run. Tick the phases and check **Settings → Agent**. |
| An agent phase fails | Make sure the agent CLI is installed and signed in (for Cursor: `agent login`). The error text on the Sync up tab usually says why. |
| Sync up is slow | Agent phases can take minutes on large projects. Start with fewer phases. |
| Tree-sitter gives no result | Use the **Sync Rate scanner**. Tree-sitter is experimental, and its parts may not be installed. |

## Next

- [Each view](./05-views.md)
- [Screenshot walkthrough](./walkthrough.md)
