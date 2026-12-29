import { z } from "zod";
import {
  articleAccess,
  publicComment,
  commentSubmission,
  githubProfile,
  moderationDecision,
} from "./comments.js";

const row = z.strictObject({
  ...publicComment.shape,
  annotation: publicComment.shape.annotation.unwrap().nullable().optional(),
  parentId: publicComment.shape.id.nullable().optional(),
  githubId: publicComment.shape.id.nullable().optional(),
  avatar: publicComment.shape.avatar.unwrap().nullable().optional(),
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
      "corkoro-comments-v4",
      "corkoro-comments-v5",
    ]),
    articles: z.array(articleAccess).optional(),
    sequence: z.number().int().nonnegative(),
    comments: z.array(row),
  })
  .superRefine((value, ctx) => {
    const annotations = value.format === "corkoro-comments-v5";
    const profiles = annotations || value.format === "corkoro-comments-v4";
    if (
      (profiles || value.format === "corkoro-comments-v3") !==
        (value.articles !== undefined) ||
      new Set(value.articles?.map((a) => a.articleId)).size !==
        (value.articles?.length ?? 0)
    )
      ctx.addIssue({ code: "custom", message: "Invalid article access" });
    let previous = 0;
    const approved = new Map<number, string>();
    for (const item of value.comments) {
      if (
        annotations !== (item.annotation !== undefined) ||
        (item.annotation != null && item.parentId != null) ||
        profiles !== (item.parentId !== undefined) ||
        profiles !== (item.avatar !== undefined) ||
        profiles !== (item.githubId !== undefined) ||
        (item.parentId != null &&
          approved.get(item.parentId) !== item.articleId) ||
        (item.avatar === "github" && !item.githubId) ||
        (item.githubId != null &&
          !githubProfile.shape.login.safeParse(item.displayName).success) ||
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
      if (item.status === "approved") approved.set(item.id, item.articleId);
    }
  });
