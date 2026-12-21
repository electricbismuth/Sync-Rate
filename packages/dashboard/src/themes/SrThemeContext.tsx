import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getGraphicTheme, isGraphicThemeId, type GraphicTheme, type GraphicThemeId } from "./graphics";
import { applyTheme } from "./srThemeEngine";
import { getPreset } from "./srThemePresets";
import { DEFAULT_THEME_CONFIG, type HeadingFont, type PresetId, type ThemeConfig, type ThemePreset } from "./types";

const STORAGE_KEY = "sync-rate-theme";

interface ThemeApi {
  config: ThemeConfig;
  preset: ThemePreset;
  graphic: GraphicTheme;
  setPreset: (id: PresetId) => void;
  setAccent: (id: string) => void;
  setHeadingFont: (font: HeadingFont) => void;
  setGraphicTheme: (id: GraphicThemeId) => void;
}

const Ctx = createContext<ThemeApi | null>(null);

function readStored(): ThemeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THEME_CONFIG;
    const parsed = { ...DEFAULT_THEME_CONFIG, ...JSON.parse(raw) } as ThemeConfig;
    if (!isGraphicThemeId(parsed.graphicThemeId)) parsed.graphicThemeId = "classic";
    return parsed;
  } catch {
    return DEFAULT_THEME_CONFIG;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ThemeConfig>(() => readStored());
  useEffect(() => {
    applyTheme(config);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  const setPreset = useCallback((presetId: PresetId) => {
    const preset = getPreset(presetId);
    setConfig((c) => ({ ...c, presetId, accentId: preset.defaultAccentId }));
  }, []);
  const setAccent = useCallback((accentId: string) => setConfig((c) => ({ ...c, accentId })), []);
  const setHeadingFont = useCallback((headingFont: HeadingFont) => setConfig((c) => ({ ...c, headingFont })), []);
  const setGraphicTheme = useCallback((graphicThemeId: GraphicThemeId) => setConfig((c) => ({ ...c, graphicThemeId })), []);

  const value = useMemo<ThemeApi>(() => ({
    config,
    preset: getPreset(config.presetId),
    graphic: getGraphicTheme(config.graphicThemeId),
    setPreset,
    setAccent,
    setHeadingFont,
    setGraphicTheme,
  }), [config, setPreset, setAccent, setHeadingFont, setGraphicTheme]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme requires ThemeProvider");
  return ctx;
}
