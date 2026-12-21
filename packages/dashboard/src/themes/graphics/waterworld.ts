import type { GraphicTheme } from "./types";
import "./waterworld.css";

/**
 * Water world. Deep ocean HUD, kelp and current links, frosted bubble nodes,
 * and sea-glass buttons.
 */
export const waterworldGraphic: GraphicTheme = {
  id: "waterworld",
  name: "Water world",
  blurb: "Deep ocean panes, sea-glass nodes, and current-flow links.",
  recipe: {
    gui: "Deep ocean shell with soft caustic light and a tide-line header.",
    hud: "Sea-glass HUD: translucent teal panels with gentle underwater blur.",
    nodes: "Air-bubble cards with soft oval glass edges and pale foam fill.",
    links: "Ocean currents: teal streams with a slow wave dash.",
    buttons: "Sea-glass chips with a bright foam accent.",
  },
};
