import type { GraphicTheme } from "./types";
import "./starship.css";

/**
 * Sci-fi starship bridge. Textured metal frames, LED wire links,
 * and frosted glass HUD panes over a dark hull.
 */
export const starshipGraphic: GraphicTheme = {
  id: "starship",
  name: "Starship bridge",
  blurb: "Textured metal borders, LED wire links, frosted glass HUD panes.",
  recipe: {
    gui: "Dark hull plating with brushed-metal header rails and cool rim light.",
    hud: "Semi-transparent cyan glass panes with a soft frost blur and metal edge trim.",
    nodes: "Brushed metal cards with riveted corners and a faint instrument glow.",
    links: "LED cable runs: bright core, outer glow, and a slow pulse along the stroke.",
    buttons: "Beveled console keys with a lit accent face when active.",
  },
};
