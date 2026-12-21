import type { GraphicTheme } from "./types";
import "./lavaplanet.css";

/**
 * Lava planet. Magma cracks, ember glow links, heat-shielded HUD glass,
 * and scorched basalt node plates.
 */
export const lavaplanetGraphic: GraphicTheme = {
  id: "lavaplanet",
  name: "Lava planet",
  blurb: "Basalt plates, magma cracks, ember-glow links, and heat-hazed HUD glass.",
  recipe: {
    gui: "Charred basalt shell with glowing magma veins along the header rail.",
    hud: "Heat-shield glass: dark smoke panels with orange rim light and ash speckles.",
    nodes: "Scorched basalt cards with hot-metal edges and a soft ember under-glow.",
    links: "Lava rivers: bright orange cores with a slow magma pulse.",
    buttons: "Forged metal keys with a molten accent face.",
  },
};
