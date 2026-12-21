# 5. Each view

Each tab at the top of Sync Rate shows one view. This page explains each one in simple steps.

**In plain words:** a **view** is one way of looking at your project. Some views show maps (Feature Trace, Architecture, Flows, Code Map, UI). Others are tools (Sync up, Agent, Settings).

## Before you start

- [ ] A project is open and has maps. If not, see [Open an existing project](./03-open-existing.md) or [Run Sync up](./sync-up.md).

## How editing and saving works

**In plain words:** when you edit a map, Sync Rate **saves the change right away** into the project's maps (in its `.sync-rate/` folder). You do not need to press a save button for each edit. The change is also **tracked**, so you and the agent can see it and later make the code match.

There are two ways to change a map:

- **Edit it yourself.** On most views you can change the text that describes an item (its summary or purpose). On the **UI** view you can also add, move, resize, change, and delete elements.
- **Ask the Agent to propose it.** For anything you cannot do by hand, such as adding or deleting features, flow steps, or architecture boxes, describe the change in **Agent → Build** and press **Propose changes**. The agent marks the change on the maps, and you accept or reject it. See [Use the Agent: Ask and Build](./08-agent-ask-build.md).

**What the changes button shows**

- After you save an edit, it is marked **"Changed, waiting for build"**, and the changes button in the top bar adds it to **"waiting for build"** (for example *"5 waiting for build"*).
- Agent proposals that you have not answered yet are counted as **"proposed"**.

**How to undo an edit**

1. Select the item you changed. Under its text, press **Undo**. *You should see:* the old text comes back.
2. Or click the changes button in the top bar to open **Build mode**, find the change in the waiting list, and press **Discard**.

**Backup copy:** click the project name and choose **Save project** to keep a dated backup copy of the maps in `.sync-rate/snapshots/`.

**Build the code to match:** when your edits are ready, open **Agent → Build** and press **Build code**. The agent updates the source code to match the maps.

## Feature Trace

**What it is:** a list of everything the app is supposed to do. Each card is one **feature**, such as *Defeat the raid boss*.

![Feature Trace](../images/05-feature-trace.png)

1. Click **Feature Trace** in the top bar. *You should see:* feature cards, a count line, and a **Coverage** badge.
2. Press **+** on a card (or **+ Expand all**) to show its **touchpoints**: the screens, commands, or jobs where the feature starts. *You should see:* the touchpoints under the card.
3. Use the search box or the kind buttons (UI, CLI, Job, Storage) to find features.
4. Click any row to see its details in the side pane on the right.

### Select and focus

![Expand and select](../images/06-expand-select.png)

1. Tick the boxes next to the features or touchpoints you care about. *You should see:* a selection bar with **Focus**, **Ask**, and **Clear**.
2. Press **Focus**. *You should see:* only your selection, as an ordered trace from start to the code that runs.

![Focus view](../images/07-focus.png)

3. Press **Back** to return to all features.

### Lineage tracing

1. In the focus view, find a function in a step.
2. Press **Lineage** next to it. *You should see:* a map of where that function's values come from and where they go (parameters, variables, return values, and the functions that decide or set them).
3. If the button says lineage is not available yet, run **Sync up** so the code-first scan writes the data-flow graph.

### How to edit Feature Trace

You can **change the summary text** of a feature, a touchpoint, or a step. You cannot add, rename, delete, or reconnect them by hand. For that, ask the Agent to propose the change.

**Change a summary**

1. Click the feature card, touchpoint, or step. *You should see:* its details in the side pane on the right, with a **Summary** and an **Edit** button.
2. Press **Edit**. *You should see:* a text box with **Save** and **Cancel**.
3. Change the text.
4. Press **Save** (or **Cancel** to keep the old text). *You should see:* the new text, marked "Changed, waiting for build", and an **Undo** link.

![Editing a feature summary](../images/14-edit-feature-summary.png)

**Add, rename, or delete a feature, touchpoint, or step**

1. Open **Agent → Build**.
2. Describe the change, for example *"Add a feature called Pause game"* or *"Remove the Upgrade ants feature"*.
3. Make sure **Feature Trace** is ticked under **Maps the agent may change**, then press **Propose changes**.
4. Review the proposal on the Feature Trace (green is added, red is removed, orange is changed) and press **Accept** or **Reject**.
5. Press **Build code** when you are ready.

## Architecture

**What it is:** the big picture of your system: the programs, where they run, and what they send each other. The agent writes it.

![Architecture](../images/11-architecture.png)

1. Click **Architecture**. *You should see:* the project name, a summary, and three buttons: **Diagram**, **Table**, **Mermaid**.
2. **Diagram** shows zones with building blocks inside. Click a block to see its details.
3. **Table** lists connections: From, To, What, How.
4. **Mermaid** shows the diagram as text. Press **Copy Mermaid** to copy it.
5. If there is no architecture yet, press **Build architecture**.

### How to edit Architecture

You can **change the purpose text** of a building block (box) and the **"What is sent"** text of a connection. You cannot add, rename, move, or delete zones, boxes, or connections by hand. For that, ask the Agent to propose the change.

**Change a box's purpose**

1. Click **Architecture**, then **Diagram**.
2. Click a box inside a zone. *You should see:* the box's details in the side pane, with **Purpose** and an **Edit** button.
3. Press **Edit**, change the text, and press **Save**. *You should see:* the new purpose, marked "Changed, waiting for build", with **Undo**.

**Change what a connection sends**

1. Click **Table**.
2. Click a connection row. *You should see:* its details with **What is sent** and an **Edit** button.
3. Press **Edit**, change the text, and press **Save**.

**Add, rename, or remove zones, boxes, or connections**

1. Open **Agent → Build** and describe the change, for example *"Add a save-game service that stores progress"*.
2. Tick **Architecture** under **Maps the agent may change** and press **Propose changes**.
3. Review and **Accept** or **Reject**, then **Build code** when ready.

## Flows

**What it is:** the steps or process to get a task or feature done. It is a tree: **domains** (areas of the app), then **flows**, then each flow's **steps** in order.

![Flows](../images/12-flows.png)

1. Click **Flows**.
2. Press **+** on a domain to open its flows, then on a flow to see its steps.
3. Click a step to see its details in the side pane.

### How to edit Flows

You can **change the summary text** of a domain, flow, or step. You cannot add, delete, rename, or reconnect flow steps or links by hand. For that, ask the Agent to propose the change.

**Change a summary**

1. Click **Flows**, then click a domain, flow, or step. Open a group with **+** to reach the flows and steps inside. *You should see:* its details in the side pane, with **Summary** and **Edit**.
2. Press **Edit**, change the text, and press **Save**. *You should see:* the new text, marked "Changed, waiting for build", with **Undo**.

**Move nodes on screen (layout only)**

1. Click the **lock** button in the map controls on the left to unlock the layout.
2. Drag nodes to arrange them. *You should see:* the nodes stay where you drop them for now. This only changes the picture on screen; it is not a tracked change and does not change the flow itself.

**Add, delete, or reconnect flow steps**

1. Open **Agent → Build** and describe the change, for example *"Add a step where the player confirms before selling an ant"*.
2. Tick **Flows** under **Maps the agent may change** and press **Propose changes**.
3. Review and **Accept** or **Reject**, then **Build code** when ready.

## Code Map

**What it is:** a map of your code: files, classes, functions, and variables, and how they connect. It is built by the code-first scan, with no AI tokens.

![Code Map](../images/10-code-map.png)

1. Click **Code Map**. *You should see:* groups such as layers, with **+** buttons.
2. Press **+** on a group to open the next level, or **Expand next level** to open every group on screen. **Collapse all** closes them.
3. Type in **Search the Code Map…** to find a file, class, or function.
4. Use the node kind buttons to show or hide files, classes, functions, or variables.
5. Use the layout buttons (left-right, top-down, dendrogram, alluvial) and the zoom controls to change how it looks.
6. Click a node to see its details, and use **Trace lineage** to follow a value.

### How to edit Code Map

You can **change the summary text** of a node, such as a file, class, or function. You cannot add, delete, rename, or reconnect Code Map nodes or edges by hand. The Code Map is built from your code by the code-first scan, and the Agent can propose changes to it.

**Change a node's summary**

1. Click **Code Map** and open groups with **+** or **Expand next level** until you see the node.
2. Click the node. *You should see:* its details in the side pane, with **Summary** and **Edit**.
3. Press **Edit**, change the text, and press **Save**. *You should see:* the new summary, marked "Changed, waiting for build", with **Undo**.

**Move nodes on screen (layout only)**

Unlock the layout with the **lock** button in the map controls, then drag nodes. This only changes the picture on screen.

**Change the code structure itself**

- Change the source code, then run **Sync up** so the Code Map is rebuilt from the code.
- Or open **Agent → Build**, describe the change, tick **Code Map**, and press **Propose changes**. Then **Accept** and **Build code**.

## UI

**What it is:** a canvas of your screens, showing how the front end is supposed to look and feel.

1. Click **UI**. *You should see:* a list of pages on the left and one page on the canvas.
2. Click a page in the left list to show that page.
3. Click a page title or an element to edit its name, text, and **purpose** in the side pane.
4. Use the **draw tools** to add shapes and widgets. Moves and edits are saved as changes, so you can review and build them later ([Use the Agent](./08-agent-ask-build.md)).

### How to edit UI

The **UI** view is the one you can edit most freely: you can add, move, resize, change, and delete elements on a screen. There is no button to add or delete a whole page (screen) by hand; ask the Agent to propose that.

![Editing a UI element](../images/15-edit-ui-element.png)

**Pick a screen**

1. Click **UI**.
2. Click a page in the **Pages** list on the left. *You should see:* that screen on the canvas, and its **Name**, **Route**, and **Purpose**, each with an **Edit** button.

**Change a screen's name, route, or purpose**

1. With the page selected (click its title on the canvas or in the list), press **Edit** next to **Name**, **Route**, or **Purpose**.
2. Change the text and press **Save**. *You should see:* the new text, marked "Changed, waiting for build".

**Add an element (shape or component)**

1. In the draw tools bar above the canvas, click a shape (Rectangle, Circle, Triangle, Line, Text) or a widget (Button, Input, Image, and so on).
2. Drag on the page to draw it. *You should see:* the new element on the page, and the tool goes back to **Select**.
3. Press **Esc** to go back to **Select** without drawing.

**Select, move, and resize an element**

1. Make sure **Select** is active, then click an element. *You should see:* it is highlighted, and its details appear in the side pane.
2. Drag the element to **move** it.
3. Drag one of the two round handles on the selected element to **resize** it.

**Change an element's type, name, text, or purpose**

1. Select the element.
2. Under **Type**, choose a different kind from the list, for example change a Circle into a Button.
3. Press **Edit** next to **Name**, **Text shown**, or **Purpose**, change the text, and press **Save**.

**Delete an element**

1. Select the element.
2. Press **Delete** at the top of the side pane, or press the **Delete** or **Backspace** key. *You should see:* the element is removed from the page and the change is tracked as waiting for build.

**Add or remove a whole screen**

1. Open **Agent → Build** and describe it, for example *"Add a settings screen with a sound switch"*.
2. Tick **UI** under **Maps the agent may change** and press **Propose changes**.
3. Review and **Accept** or **Reject**, then **Build code** when ready.

Changes on the UI map are tracked like edits on other maps. Undo them with **Undo** under the edited text, or with **Discard** in Build mode.

## Sync up

Runs and watches the scans that build the maps. See [Run Sync up](./sync-up.md).

## Agent

Full-page **Ask** and **Build**. See [Use the Agent: Ask and Build](./08-agent-ask-build.md).

## Settings

1. Click **Settings**.
2. **Agent:** choose the agent platform, model, default permission, and an optional workspace folder.
3. **Agent audio:** choose the voice mode, voice engine, voice, and speed.
4. **Theme:** change the look.
5. **Plugins:** see each plugin as OK or Broken, and turn it on or off.

## Help

The **Help** menu links to the GitHub documentation, tutorial videos, and an about note.

## Plugin tabs

Healthy plugins under `plugins/` add their own tabs, such as **API**, **Languages**, **Notes**, and **Security**. See [Make your own plugin tab](./07-plugins-and-ai.md).

## If something goes wrong

| Problem | What to try |
|---|---|
| A view says there is nothing yet | That map has not been built. Open **Sync up**, tick that phase, and press **Start Sync up**. |
| A map looks crowded | Use **Collapse all**, then open only the groups you need. |
| I cannot find the side pane | It shows on the map views. Drag its left edge to make it wider. |

## Next

- [Side pane](./06-side-pane.md)
- [Screenshot walkthrough](./walkthrough.md)
