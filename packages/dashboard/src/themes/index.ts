import "./graphics/bitforest";
import "./graphics/lavaplanet";
import "./graphics/starship";
import "./graphics/waterworld";

export { ThemeProvider, useTheme } from "./SrThemeContext";
export { PRESETS, getPreset, getAccent } from "./srThemePresets";
export { applyTheme } from "./srThemeEngine";
export { GRAPHIC_THEMES, getGraphicTheme, isGraphicThemeId } from "./graphics";
export type { HeadingFont, PresetId, ThemeConfig, ThemePreset, AccentSwatch, GraphicThemeId } from "./types";
export type { GraphicTheme, GraphicThemeRecipe } from "./graphics";
export { DEFAULT_THEME_CONFIG } from "./types";
