import { z } from "zod";
import { idSchema } from "../../content-contract/src/id.js";

const id = z.number().int().positive();
export const annotationLimit = 120;
export const annotationText =
  /^(?=.*[^\s\p{Cf}])[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]+$/u;
const annotation = z.strictObject({
  quote: z
    .string()
    .refine(
      (text) =>
        text === text.trim() &&
        annotationText.test(text) &&
        Array.from(text).length <= annotationLimit,
    ),
  block: z.number().int().nonnegative(),
  start: z.number().int().nonnegative(),
});
export type Annotation = z.infer<typeof annotation>;

function singleTarget(item: { parentId?: number; annotation?: Annotation }) {
  return item.parentId === undefined || item.annotation === undefined;
}

export const avatarPreset = z.enum([
  "leaf",
  "cat",
  "whale",
  "fox",
  "flower",
  "planet",
]);
export const githubProfile = z.object({
  id,
  login: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
});
export const githubExchange = z.strictObject({
  code: z.string().regex(/^[a-zA-Z0-9_-]{1,256}$/),
  verifier: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
  redirectUri: z.url().max(2048),
});
const message = z.strictObject({
  articleId: idSchema,
  body: z.string().trim().min(1).max(4000),
  parentId: id.optional(),
  annotation: annotation.optional(),
  avatar: avatarPreset.optional(),
  email: z.email().max(254).optional(),
});
export const commentSubmission = message
  .extend({
    displayName: z.string().trim().min(1).max(80),
  })
  .refine(singleTarget);
const signedMessage = message.extend({
  avatar: z.union([avatarPreset, z.literal("github")]).optional(),
});
export const githubSubmission = signedMessage.refine(singleTarget);

export const publicComment = signedMessage
  .omit({ email: true })
  .extend({
    id,
    displayName: commentSubmission.shape.displayName,
    githubId: id.optional(),
    createdAt: z.iso.datetime(),
  })
  .refine(singleTarget);
export type PublicComment = z.infer<typeof publicComment>;
export type GithubProfile = z.infer<typeof githubProfile>;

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
