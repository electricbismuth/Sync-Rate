import type { GraphicTheme } from "./types";

/** Default Sync Rate look: flat panels, soft borders, no costume. */
export const classicGraphic: GraphicTheme = {
  id: "classic",
  name: "Classic",
  blurb: "The plain Sync Rate chrome with no costume on top.",
  recipe: {
    gui: "Flat root and panel colors from the color theme.",
    hud: "Simple panel fill; glass cards use a light blur.",
    nodes: "Rounded rectangles with a thin border.",
    links: "Solid theme-colored strokes.",
    buttons: "Flat elevated chips with a quiet border.",
  },
};
