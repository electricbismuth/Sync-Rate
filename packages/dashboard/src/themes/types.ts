import type { GraphicThemeId } from "./graphics/types";

export type PresetId = "night-signal" | "graphite-mint" | "dusk-coral" | "paper-signal";
/** UI font choices shown in Settings (applies to all text). Cascadia Code, Arial, or Inconsolata. */
export type HeadingFont = "cascadia" | "arial" | "inconsolata";
export type { GraphicThemeId };

export interface AccentSwatch {
  id: string;
  name: string;
  accent: string;
  accentDim: string;
  accentBright: string;
}

export interface ThemePreset {
  id: PresetId;
  name: string;
  isDark: boolean;
  colors: Record<string, string>;
  accentSwatches: AccentSwatch[];
  defaultAccentId: string;
}

export interface ThemeConfig {
  presetId: PresetId;
  accentId: string;
  headingFont?: HeadingFont;
  /** Costume pack for panes, nodes, links, and buttons. */
  graphicThemeId?: GraphicThemeId;
}

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  presetId: "night-signal",
  accentId: "signal",
  headingFont: "cascadia",
  graphicThemeId: "classic",
};
