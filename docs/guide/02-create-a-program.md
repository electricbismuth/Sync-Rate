# 2. Create a new program (start from scratch)

Use this when you have an **idea** but no code yet. You describe the program, the agent plans it on the maps with you, and only then does it write the code.

**In plain words:** you tell the agent what you want to build. It draws the plan as maps (features, architecture, flows, UI). You look at the plan, keep what you like, and then let it build.

## Before you start

- [ ] Sync Rate is running and you can see the start screen ([Install](./01-install.md)).
- [ ] An AI agent CLI is installed, signed in, and chosen in **Settings → Agent** ([Use the Agent](./08-agent-ask-build.md)). The agent does the planning here, so you need one.
- [ ] You know which folder your new project should go in, for example `~/Projects`.

## Steps

### Step 1. Press **Create a new project**

On the start screen, press **Create a new project**.

**You should see:** a box called **Project folder name** and a folder browser titled *"Where should the project folder go?"*

### Step 2. Name the folder

Type a short name with no spaces, for example `my-game`.

### Step 3. Pick where it should live, then create it

In the folder browser, open the parent folder you want (for example `Projects`), then press **Create and open**.

**You should see:** "New project ready. Tell the agent what to create, then propose → accept → build." Sync Rate makes a new folder with a small `README.md` and an empty `.sync-rate/` folder for the maps. You land in **Agent → Build**.

### Step 4. Describe your program

The Build box says: *"What program would you like to create? Describe it below. The agent will propose graph nodes for each section (Architecture, Feature Trace, Flows, Code Map, UI). Accept the ones you like, then press Build code to have the agent write the project."*

Type a description. For example:

> A tower defense game where ants defend their colony from waves of invaders. Players pick a caste, place defenders, start waves, and fight a boss every five waves.

**Tip:** say what people can do, what the screens should look like, and anything you care about. The more you say, the closer the plan will be to what you imagined.

### Step 5. Let the agent propose the plan

Leave **Plan** selected for a full blueprint (or pick **Quick** for a small plan), then press **Propose changes**.

**You should see:** "The agent is planning…". When it finishes, a list called **Proposed** appears, and the maps show the planned pieces (green means added).

### Step 6. Review the plan

Look at the maps: **Feature Trace**, **Architecture**, **Flows**, and **UI**. Use **Walkthrough** to step through the proposals. Press **Accept** for the ones you like and **Reject** for the ones you do not. **Accept all** and **Reject all** do the whole list.

**You should see:** accepted items move to "waiting for build". You can also change the maps yourself, for example by editing a UI page's purpose.

### Step 7. Build the code

Press **Build code**.

**You should see:** "The agent is updating the code…". When it finishes, your project folder has real files.

### Step 8. Check the result

Run **Sync up** from the **Sync up** tab to refresh the maps from the new code. Then look at **Feature Trace** to see whether the program does what you planned.

## Want to talk instead of type?

Turn on **Mic on** in the Agent audio bar and speak your description. See [Voice modes](./09-voice-modes.md).

## If something goes wrong

| Problem | What to try |
|---|---|
| "Give the new project a folder name first." | Type a name in **Project folder name** before pressing **Create and open**. |
| An error that the folder already exists | Pick a different name. Sync Rate does not overwrite an existing folder. |
| **Propose changes** does nothing or fails | Check **Settings → Agent**: is your agent CLI installed and signed in? |
| The plan is not what you wanted | **Reject** it, describe the change in more detail, and press **Propose changes** again. |
| **Build code** is greyed out | Accept at least one proposal first, or make an edit to a map. |

## Next

- [Use the Agent: Ask and Build](./08-agent-ask-build.md)
- [Each view](./05-views.md)
