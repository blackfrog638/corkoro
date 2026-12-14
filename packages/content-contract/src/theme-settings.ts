import { z } from "zod";

export const themeApiVersion = 1;
export const colors = z.strictObject({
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

export const themeSettings = colors.extend({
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
});
