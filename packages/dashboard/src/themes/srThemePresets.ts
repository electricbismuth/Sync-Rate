import type { AccentSwatch, ThemePreset } from "./types";

const DARK: AccentSwatch[] = [
  { id: "signal", name: "Signal", accent: "#3d9bfd", accentDim: "#2f7fd4", accentBright: "#6bb3ff" },
  { id: "mint", name: "Mint", accent: "#3ecf8e", accentDim: "#2fae76", accentBright: "#6ae0ac" },
  { id: "coral", name: "Coral", accent: "#ff6b4a", accentDim: "#e05538", accentBright: "#ff8f75" },
  { id: "sand", name: "Sand", accent: "#d2b48c", accentDim: "#b8986f", accentBright: "#e4cbaa" },
];

const LIGHT: AccentSwatch[] = [
  { id: "signal", name: "Signal", accent: "#2563eb", accentDim: "#1d4ed8", accentBright: "#3b82f6" },
  { id: "mint", name: "Mint", accent: "#059669", accentDim: "#047857", accentBright: "#10b981" },
  { id: "coral", name: "Coral", accent: "#e11d48", accentDim: "#be123c", accentBright: "#f43f5e" },
  { id: "slate", name: "Slate", accent: "#475569", accentDim: "#334155", accentBright: "#64748b" },
];

export const PRESETS: ThemePreset[] = [
  {
    id: "night-signal",
    name: "Night Signal",
    isDark: true,
    defaultAccentId: "signal",
    accentSwatches: DARK,
    colors: {
      root: "#0b1220", surface: "#121a2b", elevated: "#1a2438", panel: "#101827",
      "text-primary": "#f5f8fc", "text-secondary": "#d5deea", "text-muted": "#b7c3d4",
    },
  },
  {
    id: "graphite-mint",
    name: "Graphite Mint",
    isDark: true,
    defaultAccentId: "mint",
    accentSwatches: DARK,
    colors: {
      root: "#0e1110", surface: "#151a18", elevated: "#1e2622", panel: "#121714",
      "text-primary": "#f4faf6", "text-secondary": "#d4e6da", "text-muted": "#b7d0c2",
    },
  },
  {
    id: "dusk-coral",
    name: "Dusk Coral",
    isDark: true,
    defaultAccentId: "coral",
    accentSwatches: DARK,
    colors: {
      root: "#140f12", surface: "#1c1519", elevated: "#281c22", panel: "#181217",
      "text-primary": "#fff6f8", "text-secondary": "#f0d6de", "text-muted": "#d7b8c2",
    },
  },
  {
    id: "paper-signal",
    name: "Paper Signal",
    isDark: false,
    defaultAccentId: "signal",
    accentSwatches: LIGHT,
    colors: {
      root: "#f3f6fb", surface: "#ffffff", elevated: "#e8eef7", panel: "#f7f9fc",
      "text-primary": "#101828", "text-secondary": "#243044", "text-muted": "#3c4d66",
    },
  },
];

export function getPreset(id: string): ThemePreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

export function getAccent(preset: ThemePreset, accentId: string): AccentSwatch {
  return (
    preset.accentSwatches.find((s) => s.id === accentId) ??
    preset.accentSwatches.find((s) => s.id === preset.defaultAccentId) ??
    preset.accentSwatches[0]
  );
}
