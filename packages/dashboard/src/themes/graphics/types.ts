/**
 * A graphic theme is a visual dress-up pack for Sync Rate chrome.
 * Each pack lives in its own file and describes how to paint:
 * gui (shell), hud (panes), nodes, links, and buttons.
 */
export type GraphicThemeId = "classic" | "starship" | "bitforest" | "lavaplanet" | "waterworld";

export interface GraphicThemeRecipe {
  /** App shell, headers, and overall frame. */
  gui: string;
  /** Side panes, glass cards, and HUD overlays. */
  hud: string;
  /** Map / graph node cards. */
  nodes: string;
  /** Edges and connection lines. */
  links: string;
  /** Primary and secondary buttons. */
  buttons: string;
}

export interface GraphicTheme {
  id: GraphicThemeId;
  name: string;
  blurb: string;
  recipe: GraphicThemeRecipe;
}
