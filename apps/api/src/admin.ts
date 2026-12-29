import {
  commentQueue,
  articleAccess,
  accessRequest,
  accessSummary,
  moderationCursor,
  moderationDecision,
} from "../../../packages/api-contract/src/comments.js";
import {
  commentsEnabled,
  parseCommentRow,
  type CommentDatabase,
} from "./comments.js";

interface AdminEnvironment {
  DB: CommentDatabase;
  COMMENT_ARTICLES?: string[];
  ADMIN_TOKEN_SHA256: string;
}

function reply(status: number, data: unknown) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function authorized(request: Request, digest: string) {
  const token = /^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(
    request.headers.get("Authorization") ?? "",
  )?.[1];
  if (!token || !/^[a-f0-9]{64}$/.test(digest)) return false;
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
  );
  let difference = 0;
  for (let i = 0; i < hash.length; i++)
    difference |= hash[i]! ^ parseInt(digest.slice(i * 2, i * 2 + 2), 16);
  return difference === 0;
}

export default {
  async fetch(request: Request, env: AdminEnvironment): Promise<Response> {
    try {
      if (!(await authorized(request, env.ADMIN_TOKEN_SHA256)))
        return reply(401, { error: "UNAUTHORIZED" });
      const url = new URL(request.url);
      if (url.pathname === "/admin/articles") {
        if (request.method !== "POST" && request.method !== "PUT")
          return reply(405, { error: "METHOD_NOT_ALLOWED" });
        const parsed = accessRequest.safeParse(
          await request.json().catch(() => null),
        );
        if (
          url.search ||
          !parsed.success ||
          (request.method === "PUT") !== (parsed.data.enabled !== undefined)
        )
          return reply(400, { error: "INVALID_ARTICLES" });
        const { ids, enabled } = parsed.data;
        const keys = JSON.stringify(ids);
        if (enabled !== undefined)
          await env.DB.prepare(
            "INSERT INTO comment_article_access(article_id,enabled) SELECT value,? FROM json_each(?) WHERE true ON CONFLICT(article_id) DO UPDATE SET enabled=excluded.enabled",
          )
            .bind(Number(enabled), keys)
            .run();
        const { results } = await env.DB.prepare(
          "SELECT j.value AS articleId, a.enabled AS enabled, (SELECT count(*) FROM public_comments WHERE articleId=j.value) AS count FROM json_each(?) j LEFT JOIN comment_article_access a ON a.article_id=j.value ORDER BY j.key",
        )
          .bind(keys)
          .all();
        const articles = results.map((item) => {
          const row = item as {
            articleId: string;
            enabled: number | null;
            count: number;
          };
          return {
            ...row,
            enabled:
              row.enabled === null
                ? (env.COMMENT_ARTICLES?.includes(row.articleId) ?? false)
                : row.enabled === 1,
          };
        });
        return reply(200, accessSummary.parse({ articles }));
      }
      if (url.pathname.startsWith("/admin/articles/")) {
        const id = articleAccess.shape.articleId.safeParse(
          url.pathname.slice("/admin/articles/".length),
        );
        if (!id.success || url.search)
          return reply(400, { error: "INVALID_ARTICLE" });
        if (request.method === "GET")
          return reply(200, {
            articleId: id.data,
            enabled: await commentsEnabled(
              env.DB,
              id.data,
              env.COMMENT_ARTICLES,
            ),
          });
        if (request.method !== "PUT")
          return reply(405, { error: "METHOD_NOT_ALLOWED" });
        const body = articleAccess.safeParse(
          await request.json().catch(() => null),
        );
        if (!body.success || body.data.articleId !== id.data)
          return reply(400, { error: "INVALID_ARTICLE" });
        await env.DB.prepare(
          "INSERT INTO comment_article_access(article_id,enabled) VALUES(?,?) ON CONFLICT(article_id) DO UPDATE SET enabled=excluded.enabled",
        )
          .bind(id.data, Number(body.data.enabled))
          .run();
        return reply(200, body.data);
      }
      if (url.pathname === "/admin/comments") {
        if (request.method !== "GET")
          return reply(405, { error: "METHOD_NOT_ALLOWED" });
        const queue = commentQueue.safeParse(
          url.searchParams.get("status") ?? "pending",
        );
        const raw = url.searchParams.get("after") ?? "0";
        const cursor = moderationCursor.safeParse(
          /^\d+$/.test(raw) ? Number(raw) : NaN,
        );
        if (
          !queue.success ||
          !cursor.success ||
          [...url.searchParams.keys()].some(
            (key) => key !== "after" && key !== "status",
          ) ||
          url.searchParams.size !== new Set(url.searchParams.keys()).size
        )
          return reply(400, { error: "INVALID_PAGE" });
        const { results } = await env.DB.prepare(
          "SELECT id, article_id AS articleId, display_name AS displayName, body, annotation, created_at AS createdAt FROM comments WHERE " +
            (queue.data === "pending"
              ? "status='pending'"
              : queue.data === "visible"
                ? "status='approved' AND hidden=0"
                : "status='approved' AND hidden=1") +
            " AND id>? ORDER BY id LIMIT 50",
        )
          .bind(cursor.data)
          .all();
        return reply(200, { comments: results.map(parseCommentRow) });
      }
      const match =
        /^\/admin\/comments\/([1-9]\d*)\/(approve|reject|hide|unhide)$/.exec(
          url.pathname,
        );
      if (!match) return reply(404, { error: "NOT_FOUND" });
      if (request.method !== "POST")
        return reply(405, { error: "METHOD_NOT_ALLOWED" });
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || url.search)
        return reply(400, { error: "INVALID_REQUEST" });
      if (match[2] === "hide" || match[2] === "unhide") {
        const hidden = match[2] === "hide";
        const updated = await env.DB.prepare(
          "UPDATE comments SET hidden=? WHERE id=? AND status='approved' RETURNING id",
        )
          .bind(Number(hidden), id)
          .all();
        if (updated.results.length)
          return reply(200, { id, status: hidden ? "hidden" : "visible" });
        const found = await env.DB.prepare("SELECT id FROM comments WHERE id=?")
          .bind(id)
          .all();
        return found.results.length
          ? reply(409, { error: "NOT_APPROVED" })
          : reply(404, { error: "NOT_FOUND" });
      }
      const decision = match[2] === "approve" ? "approved" : "rejected";
      const updated = await env.DB.prepare(
        "INSERT INTO comment_reviews (decision, comment_id) SELECT ?, id FROM comments WHERE id=? AND status='pending' RETURNING decision AS status",
      )
        .bind(decision, id)
        .all();
      const rows = updated.results.length
        ? updated.results
        : (
            await env.DB.prepare("SELECT status FROM comments WHERE id=?")
              .bind(id)
              .all()
          ).results;
      if (!rows.length) return reply(404, { error: "NOT_FOUND" });
      const state = moderationDecision.parse(
        (rows[0] as { status: unknown }).status,
      );
      return state === decision
        ? reply(200, { id, status: state })
        : reply(409, { error: "ALREADY_REVIEWED" });
    } catch {
      return reply(503, { error: "SERVICE_UNAVAILABLE" });
    }
  },
};
