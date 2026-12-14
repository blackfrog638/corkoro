import { z } from "zod";

export const themeApiVersion = 1;
const colors = z.strictObject({
  colorMode: z.enum(["system", "light", "dark"]),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export const themeLimits = {
  contentWidth: { min: 560, max: 960 },
  fontSize: { min: 14, max: 24 },
  homeLabel: 48,
} as const;
const pixels = ({ min, max }: { min: number; max: number }) =>
  z.number().int().min(min).max(max);

// Optional overrides stay absent in saved configs and sealed v1 bundles.
// Resolve template defaults only when displaying or rendering a theme.
export const themeSchema = z.strictObject({
  name: z.enum(["default", "folio"]),
  apiVersion: z.literal(themeApiVersion).optional(),
  settings: colors.extend({
    articleLayout: z.enum(["list", "cards"]).optional(),
    profilePosition: z.enum(["sidebar", "top"]).optional(),
    fontFamily: z.enum(["sans", "serif"]).optional(),
    palette: z.enum(["natural", "slate", "warm"]).optional(),
    contentWidth: pixels(themeLimits.contentWidth).optional(),
    fontSize: pixels(themeLimits.fontSize).optional(),
    homeLabel: z
      .string()
      .min(1)
      .max(themeLimits.homeLabel)
      .refine((s) => s === s.trim() && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(s))
      .optional(),
  }),
});
export type Theme = z.infer<typeof themeSchema>;
export type ThemeName = Theme["name"];
export type ThemeSettings = Required<Theme["settings"]>;

export const themeDefaults: Record<ThemeName, ThemeSettings> = {
  default: {
    colorMode: "system",
    accentColor: "#3b82f6",
    articleLayout: "list",
    profilePosition: "sidebar",
    fontFamily: "sans",
    palette: "natural",
    contentWidth: 740,
    fontSize: 17,
    homeLabel: "文字与记录",
  },
  folio: {
    colorMode: "system",
    accentColor: "#b54a2d",
    articleLayout: "cards",
    profilePosition: "top",
    fontFamily: "serif",
    palette: "warm",
    contentWidth: 680,
    fontSize: 18,
    homeLabel: "个人文集",
  },
};

export function initialTheme(name: ThemeName): Theme {
  const { colorMode, accentColor } = themeDefaults[name];
  return { name, settings: { colorMode, accentColor } };
}

// Old content site clients send just the two color fields.
export const siteThemeInput = z.union([themeSchema, colors]);
