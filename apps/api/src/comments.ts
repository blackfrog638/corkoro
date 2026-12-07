import {
  commentPage,
  commentSubmission,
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
) {
  const comment = commentSubmission.parse(input);
  const inserted = await db
    .prepare(
      "INSERT INTO comments (article_id, display_name, body, email) SELECT ?, ?, ?, ? WHERE COALESCE((SELECT enabled FROM comment_article_access WHERE article_id=?),?)=1 RETURNING id",
    )
    .bind(
      comment.articleId,
      comment.displayName,
      comment.body,
      comment.email ?? null,
      comment.articleId,
      Number(defaultOpen),
    )
    .all();
  return inserted.results.length === 1;
}

export async function listPublicComments(db: CommentDatabase, input: unknown) {
  const page = commentPage.parse(input);
  const { results } = await db
    .prepare(
      "SELECT id, articleId, displayName, body, createdAt FROM public_comments WHERE articleId = ? AND id > ? ORDER BY id LIMIT ?",
    )
    .bind(page.articleId, page.after, page.limit)
    .all();
  return publicComment.array().parse(results);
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
