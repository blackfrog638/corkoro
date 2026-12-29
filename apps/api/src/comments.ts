import {
  commentPage,
  commentSubmission,
  githubSubmission,
  type GithubProfile,
  publicComment,
} from "../../../packages/api-contract/src/comments.js";

export interface CommentDatabase {
  prepare(sql: string): {
    bind(...values: (string | number | null)[]): {
      run(): Promise<unknown>;
      all(): Promise<{ results: unknown[] }>;
    };
  };
}

export async function submitComment(
  db: CommentDatabase,
  input: unknown,
  defaultOpen = true,
  profile?: GithubProfile,
) {
  const comment = profile
    ? {
        ...githubSubmission.parse(input),
        displayName: profile.login,
      }
    : commentSubmission.parse(input);
  const parent = comment.parentId ?? null;
  const inserted = await db
    .prepare(
      `INSERT INTO comments (article_id, display_name, body, email, parent_id, github_id, avatar, annotation)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE COALESCE((SELECT enabled FROM comment_article_access WHERE article_id=?),?)=1
         AND (? IS NULL OR EXISTS (SELECT 1 FROM public_comments WHERE id=? AND articleId=?))
       RETURNING id`,
    )
    .bind(
      comment.articleId,
      comment.displayName,
      comment.body,
      comment.email ?? null,
      parent,
      profile?.id ?? null,
      comment.avatar ?? null,
      comment.annotation ? JSON.stringify(comment.annotation) : null,
      comment.articleId,
      Number(defaultOpen),
      parent,
      parent,
      comment.articleId,
    )
    .all();
  return inserted.results.length === 1;
}

export function parseCommentRow(row: unknown) {
  const fields = Object.fromEntries(
    Object.entries(row as Record<string, unknown>).filter(
      ([, value]) => value !== null,
    ),
  );
  if (typeof fields.annotation === "string")
    fields.annotation = JSON.parse(fields.annotation);
  return publicComment.parse(fields);
}

export async function listPublicComments(db: CommentDatabase, input: unknown) {
  const page = commentPage.parse(input);
  const { results } = await db
    .prepare(
      "SELECT id, articleId, displayName, body, createdAt, parentId, githubId, avatar, annotation FROM public_comments WHERE articleId = ? AND id > ? ORDER BY id LIMIT ?",
    )
    .bind(page.articleId, page.after, page.limit)
    .all();
  return results.map(parseCommentRow);
}
export async function commentsEnabled(
  db: CommentDatabase,
  articleId: string,
  defaults: string[] | undefined,
) {
  const { results } = await db
    .prepare(
      "SELECT COALESCE((SELECT enabled FROM comment_article_access WHERE article_id=?),?) AS enabled",
    )
    .bind(articleId, Number(defaults?.includes(articleId) ?? false))
    .all();
  return (results[0] as { enabled: number }).enabled === 1;
}
