import { bitforestGraphic } from "./bitforest";
import { classicGraphic } from "./classic";
import { lavaplanetGraphic } from "./lavaplanet";
import { starshipGraphic } from "./starship";
import { waterworldGraphic } from "./waterworld";
import type { GraphicTheme, GraphicThemeId } from "./types";

export type { GraphicTheme, GraphicThemeId, GraphicThemeRecipe } from "./types";

export const GRAPHIC_THEMES: GraphicTheme[] = [
  classicGraphic,
  starshipGraphic,
  bitforestGraphic,
  lavaplanetGraphic,
  waterworldGraphic,
];

const byId = Object.fromEntries(GRAPHIC_THEMES.map((t) => [t.id, t])) as Record<GraphicThemeId, GraphicTheme>;

export function getGraphicTheme(id: GraphicThemeId | string | undefined): GraphicTheme {
  if (id && id in byId) return byId[id as GraphicThemeId];
  return classicGraphic;
}

export function isGraphicThemeId(value: unknown): value is GraphicThemeId {
  return typeof value === "string" && value in byId;
}
