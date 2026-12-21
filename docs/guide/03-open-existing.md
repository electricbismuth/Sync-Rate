# 3. Open an existing project

Use this when you already have a project folder with code in it.

**In plain words:** you tell Sync Rate where your project is. If Sync Rate has mapped it before, it just opens the maps. If not, it can scan the code and build the maps for you.

## Before you start

- [ ] Sync Rate is running and you can see the start screen ([Install](./01-install.md)).
- [ ] You know the **full path** of your project folder, for example `/home/you/Projects/towerdefense`.
- [ ] *Optional:* an AI agent CLI, if you want the agent maps (Feature Trace, Flows, Architecture, UI). The Code Map does not need one.

## Steps

### Step 1. Enter the project folder

On the start screen, type the full path into **Project folder (absolute path)**, or press **Browse** and click through to the folder. You can also click a folder under **Recently opened**.

![Start screen](../images/01-start.png)

**You should see:** the path in the box, and the **Sync options** section below it.

### Step 2. Press **Open**

**If the project was mapped before**, Sync Rate loads the saved maps from the project's `.sync-rate/` folder.

**You should see:** the project opens on **Feature Trace**, with the project name in the top bar. Go to step 4.

**If the project has no maps yet**, Sync Rate asks what to do.

**You should see:** **Sync options** titled "No maps yet — Sync options", plus two extra buttons: **Open without sync** and **Sync up**.

### Step 3. Build the maps (only if there are no maps yet)

1. Open **Sync options**.
2. Pick a **Code scan** option. Leave **Sync Rate scanner** selected unless you want to try the experimental Tree-sitter scanner.
3. Tick the **agent maps** you want, such as Flows, Feature Trace, Architecture and UI pages. Leave them all unticked for a quick scan that uses **no AI tokens**.
4. Press **Sync up**.

![Sync options](../images/02-sync-options.png)

**You should see:** progress messages such as "Running code-first scan…" while it works.

![Sync running](../images/03-sync-running.png)

When it finishes, the project opens.

Or press **Open without sync** to open the folder now and run **Sync up** later from the **Sync up** tab.

### Step 4. Look around

- Use the tabs at the top to switch between views. See [Each view](./05-views.md).
- Click the **project name** next to **Sync Rate** to open the project menu: **Save project**, **Project Summary**, **Start Guided Tour**, **Regenerate Guided Tour**, **Close Project**.

![Project menu](../images/13-project-menu.png)

## If something goes wrong

| Problem | What to try |
|---|---|
| **Open** seems to do nothing for a while | "Opening project…" means Sync Rate is loading the maps. The first time can take a little while. Wait for it to finish. |
| An error that the folder was not found | Check the path. It must be the full path, starting from `/` (or a drive letter on Windows), and point to a folder. |
| The agent maps are empty | Those maps are made by the agent. Check the agent in **Settings → Agent**, then tick those phases on the **Sync up** tab and press **Start Sync up**. |
| The maps are out of date after you changed code | Run **Sync up** again from the **Sync up** tab. |

## Next

- [Run Sync up](./sync-up.md)
- [Main menu bar](./04-menu-bar.md)
