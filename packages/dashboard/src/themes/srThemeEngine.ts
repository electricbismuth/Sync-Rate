import { getGraphicTheme, isGraphicThemeId } from "./graphics";
import type { ThemeConfig } from "./types";
import { getAccent, getPreset } from "./srThemePresets";

/** Default UI font: Cascadia Code, then Arial, then Inconsolata. Keep in sync with index.css. */
export const DEFAULT_FONT = '"Cascadia Code", Arial, Inconsolata, sans-serif';
export const MONO_FONT = '"Cascadia Code", Inconsolata, "Courier New", monospace';

function parseHex(hex: string): [number, number, number] {
  const cleaned = hex.replace("#", "");
  const value = Number.parseInt(cleaned, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Push the active Sync Rate theme onto CSS custom properties. */
export function applyTheme(theme: ThemeConfig): void {
  const config = theme;
  const preset = getPreset(config.presetId);
  const swatch = getAccent(preset, config.accentId);
  const root = document.documentElement;
  const style = root.style;

  for (const [token, color] of Object.entries(preset.colors)) {
    style.setProperty(`--color-${token}`, color);
  }

  style.setProperty("--color-accent", swatch.accent);
  style.setProperty("--color-accent-dim", swatch.accentDim);
  style.setProperty("--color-accent-bright", swatch.accentBright);

  const [r, g, b] = parseHex(swatch.accent);
  style.setProperty("--color-border-subtle", `rgba(${r}, ${g}, ${b}, 0.12)`);
  style.setProperty("--color-border-medium", `rgba(${r}, ${g}, ${b}, 0.25)`);
  style.setProperty("--glass-border", `rgba(${r}, ${g}, ${b}, 0.12)`);

  root.dataset.theme = preset.isDark ? "dark" : "light";
  const graphicId = isGraphicThemeId(config.graphicThemeId) ? config.graphicThemeId : "classic";
  root.dataset.graphic = graphicId;
  // Touch the registry so Vite keeps the pack CSS in the bundle when a theme is chosen.
  void getGraphicTheme(graphicId);
  style.setProperty("--color-on-accent", preset.isDark ? "#071018" : "#ffffff");

  // Older saved settings used sans/serif/mono/fira; map them onto the current choices.
  // The setting applies to all UI text (body, headings, and mono helpers).
  const legacy = config.headingFont as string | undefined;
  const chosen =
    legacy === "sans" || legacy === "cascadia" ? "cascadia"
      : legacy === "serif" || legacy === "arial" ? "arial"
        : legacy === "mono" || legacy === "fira" || legacy === "inconsolata" ? "inconsolata"
          : "cascadia";
  const fonts = {
    cascadia: {
      ui: '"Cascadia Code", Arial, Inconsolata, sans-serif',
      mono: '"Cascadia Code", Inconsolata, "Courier New", monospace',
    },
    arial: {
      ui: "Arial, Helvetica, sans-serif",
      mono: 'Arial, Helvetica, "Courier New", monospace',
    },
    inconsolata: {
      ui: 'Inconsolata, "Cascadia Code", Arial, sans-serif',
      mono: 'Inconsolata, "Cascadia Code", "Courier New", monospace',
    },
  } as const;
  const pack = fonts[chosen];
  style.setProperty("--font-heading", pack.ui);
  style.setProperty("--font-sans", pack.ui);
  style.setProperty("--font-mono", pack.mono);
}
