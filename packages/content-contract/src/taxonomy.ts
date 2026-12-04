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
  })
  .refine(
    ({ category, tags }) => category !== tags,
    "Specify one or two distinct YAML properties",
  );

export const articleTaxonomy = z
  .strictObject({
    category: taxonomyLabel.optional(),
    tags: z
      .array(taxonomyLabel)
      .min(1)
      .refine((values) => new Set(values).size === values.length)
      .optional(),
  })
  .refine(({ category, tags }) => !!(category || tags));
