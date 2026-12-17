import { z } from "zod";

export const taxonomyLabel = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value === value.trim().normalize("NFC") && !/[\p{Cc}\p{Cs}]/u.test(value),
  );

export const taxonomySettings = z
  .strictObject({
    category: taxonomyLabel.optional(),
    tags: taxonomyLabel.optional(),
    date: taxonomyLabel.optional(),
    summary: taxonomyLabel.optional(),
    cover: taxonomyLabel.optional(),
    title: taxonomyLabel.optional(),
    slug: taxonomyLabel.optional(),
  })
  .refine((mapping) => {
    const keys = Object.values(mapping).filter(Boolean);
    return keys.length > 0 && new Set(keys).size === keys.length;
  }, "Specify distinct YAML properties");

export const articleTaxonomy = z
  .strictObject({
    // Keep the original scalar representation for a one-level path.
    category: z
      .union([taxonomyLabel, z.array(taxonomyLabel).min(2)])
      .optional(),
    tags: z
      .array(taxonomyLabel)
      .min(1)
      .refine((values) => new Set(values).size === values.length)
      .optional(),
  })
  .refine(({ category, tags }) => !!(category || tags));

export const articleDetails = z.strictObject({
  date: z.iso.date().optional(),
  title: taxonomyLabel.optional(),
  summary: z.string().trim().min(1).max(2000).optional(),
  cover: taxonomyLabel.optional(),
});
