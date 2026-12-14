import { z } from "zod";
import { colors, themeApiVersion, themeSettings } from "./theme-settings.js";
import { themeIds, catalog } from "./theme-catalog.generated.js";
export { themeApiVersion, themeLimits } from "./theme-settings.js";
// Optional overrides stay absent in saved configs and sealed v1 bundles.
// Resolve template defaults only when displaying or rendering a theme.
export const themeSchema = z.strictObject({
  name: z.enum(themeIds),
  apiVersion: z.literal(themeApiVersion).optional(),
  settings: themeSettings,
});
export type Theme = z.infer<typeof themeSchema>;
export type ThemeName = Theme["name"];
export type ThemeSettings = Required<Theme["settings"]>;

export const themeDefaults = Object.fromEntries(
  themeIds.map((id) => [id, catalog[id].defaults]),
) as Record<ThemeName, ThemeSettings>;
export const themeLabels = Object.fromEntries(
  themeIds.map((id) => [id, catalog[id].label]),
);
export function initialTheme(name: ThemeName): Theme {
  const { colorMode, accentColor } = themeDefaults[name];
  return { name, settings: { colorMode, accentColor } };
}

// Old content site clients send just the two color fields.
export const siteThemeInput = z.union([themeSchema, colors]);
