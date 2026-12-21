import type { GraphicTheme } from "./types";
import "./bitforest.css";

/**
 * 8-bit game-console forest. Earthy pixel backdrop, vine links,
 * and chat-bubble nodes like a retro RPG dialog.
 */
export const bitforestGraphic: GraphicTheme = {
  id: "bitforest",
  name: "8-bit forest",
  blurb: "Brown wood backdrop with green letters, vine links, and chat-bubble nodes.",
  recipe: {
    gui: "Chunky pixel wood frame with bright green lettering.",
    hud: "Brown earth / bark panes with green UI text and a wooden rail.",
    nodes: "Speech bubbles on brown fill with green labels.",
    links: "Climbing vines: bright green strokes on the brown map.",
    buttons: "Wooden cartridge keys with green labels (solid green accent keys).",
  },
};
