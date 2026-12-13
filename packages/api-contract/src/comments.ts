import { z } from "zod";
import { idSchema } from "../../content-contract/src/id.js";

export const commentSubmission = z.strictObject({
  articleId: idSchema,
  displayName: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(4000),
  email: z.email().max(254).optional(),
});

export const publicComment = commentSubmission.omit({ email: true }).extend({
  id: z.number().int().positive(),
  createdAt: z.iso.datetime(),
});

export const commentPage = z.strictObject({
  articleId: idSchema,
  after: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(100).default(50),
});
export const moderationDecision = z.enum(["approved", "rejected"]);
export const moderationCursor = commentPage.shape.after;
export const moderationList = z.strictObject({
  comments: publicComment.array().max(50),
});
export const commentQueue = z.enum(["pending", "visible", "hidden"]);
export const actionStatus = {
  approve: "approved",
  reject: "rejected",
  hide: "hidden",
  unhide: "visible",
} as const;
export const moderationReceipt = z.strictObject({
  id: publicComment.shape.id,
  status: z.enum(actionStatus),
});
export const articleAccess = z.strictObject({
  articleId: idSchema,
  enabled: z.boolean(),
});

export const accessRequest = z.strictObject({
  ids: articleAccess.shape.articleId
    .array()
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length),
  enabled: z.boolean().optional(),
});
export const accessSummary = z.strictObject({
  articles: articleAccess
    .extend({ count: z.number().int().nonnegative() })
    .array()
    .max(50),
});
