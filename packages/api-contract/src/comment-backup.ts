import { z } from "zod";
import {
  articleAccess,
  publicComment,
  commentSubmission,
  moderationDecision,
} from "./comments.js";

const row = publicComment.extend({
  hidden: z.union([z.literal(0), z.literal(1)]).optional(),
  email: commentSubmission.shape.email.unwrap().nullable(),
  status: z.enum(["pending", "approved", "rejected"]),
  decision: moderationDecision.nullable(),
  reviewedAt: z.iso.datetime().nullable(),
});
export const commentBackup = z
  .strictObject({
    format: z.enum([
      "corkoro-comments-v1",
      "corkoro-comments-v2",
      "corkoro-comments-v3",
    ]),
    articles: z.array(articleAccess).optional(),
    sequence: z.number().int().nonnegative(),
    comments: z.array(row),
  })
  .superRefine((value, ctx) => {
    if (
      (value.format === "corkoro-comments-v3") !==
        (value.articles !== undefined) ||
      new Set(value.articles?.map((a) => a.articleId)).size !==
        (value.articles?.length ?? 0)
    )
      ctx.addIssue({ code: "custom", message: "Invalid article access" });
    let previous = 0;
    for (const item of value.comments) {
      if (
        (value.format !== "corkoro-comments-v1") !==
          (item.hidden !== undefined) ||
        (item.hidden === 1 && item.status !== "approved") ||
        item.id <= previous ||
        item.id > value.sequence ||
        (item.decision === null) !== (item.reviewedAt === null) ||
        (item.decision !== null && item.decision !== item.status)
      )
        ctx.addIssue({ code: "custom", message: "Invalid comment history" });
      previous = item.id;
    }
  });
