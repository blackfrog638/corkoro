import {
  commentPage,
  commentSubmission,
  githubExchange,
  githubSubmission,
} from "../../../packages/api-contract/src/comments.js";
import {
  commentsEnabled,
  listPublicComments,
  submitComment,
} from "./comments.js";
import {
  currentProfile,
  exchangeCode,
  githubClientId,
  signOut,
  type GithubEnvironment,
} from "./github.js";

interface Environment extends GithubEnvironment {
  COMMENT_ARTICLES: string[];
  COMMENT_LIMITER: {
    limit(input: { key: string }): Promise<{ success: boolean }>;
  };
}

function reply(
  status: number,
  data: unknown,
  headers: Record<string, string> = {},
) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

async function readSubmission(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return reply(400, { error: "INVALID_COMMENT" });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32768) {
        await reader.cancel();
        return reply(413, { error: "BODY_TOO_LARGE" });
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return reply(400, { error: "INVALID_COMMENT" });
  } finally {
    reader.releaseLock();
  }
}

async function rateLimit(request: Request, env: Environment, prefix = "") {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return reply(503, { error: "LIMITER_UNAVAILABLE" });
  const decision = await env.COMMENT_LIMITER.limit({ key: prefix + ip });
  if (decision.success === false) return reply(429, { error: "RATE_LIMITED" });
  if (decision.success !== true)
    return reply(503, { error: "LIMITER_UNAVAILABLE" });
}

async function route(request: Request, env: Environment): Promise<Response> {
  const url = new URL(request.url);
  const auth = url.pathname === "/auth/github";
  const clientId = githubClientId(env);
  try {
    if (auth) {
      if (!clientId || url.search) return reply(404, { error: "NOT_FOUND" });
      if (request.headers.get("Origin") !== env.COMMENT_SITE_ORIGIN)
        return reply(403, { error: "ORIGIN_DENIED" });
      if (request.method === "DELETE") {
        await signOut(request, env.DB);
        return reply(200, { status: "signed_out" });
      }
    }
    if (!auth && request.method === "GET") {
      const args: Record<string, unknown> = Object.create(null);
      for (const [key, value] of url.searchParams) {
        if (
          Object.hasOwn(args, key) ||
          !["articleId", "after", "limit"].includes(key)
        )
          return reply(400, { error: "INVALID_PAGE" });
        args[key] =
          key === "articleId"
            ? value
            : /^\d+$/.test(value)
              ? Number(value)
              : NaN;
      }
      const page = commentPage.safeParse(args);
      if (!page.success) return reply(400, { error: "INVALID_PAGE" });
      if (
        !(await commentsEnabled(
          env.DB,
          page.data.articleId,
          env.COMMENT_ARTICLES,
        ))
      )
        return reply(404, { error: "NOT_FOUND" });
      return reply(200, {
        comments: await listPublicComments(env.DB, page.data),
        githubClientId: clientId,
        viewer: await currentProfile(request, env),
      });
    }
    if (request.method !== "POST")
      return reply(
        405,
        { error: "METHOD_NOT_ALLOWED" },
        { Allow: auth ? "POST, DELETE" : "GET, POST" },
      );
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase() !== "application/json"
    )
      return reply(415, { error: "JSON_REQUIRED" });
    const body = await readSubmission(request);
    if (body instanceof Response) return body;
    if (auth) {
      const input = githubExchange.safeParse(body);
      if (!input.success) return reply(400, { error: "INVALID_LOGIN" });
      const limited = await rateLimit(request, env, "github:");
      if (limited) return limited;
      const session = await exchangeCode(env, input.data);
      return session
        ? reply(200, session)
        : reply(401, { error: "LOGIN_FAILED" });
    }
    const profile = await currentProfile(request, env);
    if (request.headers.has("Authorization") && !profile)
      return reply(401, { error: "SESSION_EXPIRED" });
    const parsed = (profile ? githubSubmission : commentSubmission).safeParse(
      body,
    );
    if (!parsed.success) return reply(400, { error: "INVALID_COMMENT" });
    const submission = parsed.data;
    if (
      !(await commentsEnabled(
        env.DB,
        submission.articleId,
        env.COMMENT_ARTICLES,
      ))
    )
      return reply(404, { error: "NOT_FOUND" });
    const limited = await rateLimit(request, env);
    if (limited) return limited;
    if (
      !(await submitComment(
        env.DB,
        submission,
        env.COMMENT_ARTICLES?.includes(submission.articleId) ?? false,
        profile,
      ))
    ) {
      if (
        submission.parentId &&
        (await commentsEnabled(
          env.DB,
          submission.articleId,
          env.COMMENT_ARTICLES,
        ))
      )
        return reply(409, { error: "REPLY_UNAVAILABLE" });
      return reply(404, { error: "NOT_FOUND" });
    }
    return reply(202, { status: "pending" });
  } catch {
    return reply(503, { error: "SERVICE_UNAVAILABLE" });
  }
}
export default {
  async fetch(request: Request, env: Environment) {
    const origin = request.headers.get("Origin");
    const { pathname } = new URL(request.url);
    if (pathname !== "/comments" && pathname !== "/auth/github")
      return reply(404, { error: "NOT_FOUND" });
    if (!origin) return route(request, env);
    if (
      origin !== env.COMMENT_SITE_ORIGIN &&
      origin !== new URL(request.url).origin
    )
      return reply(403, { error: "ORIGIN_DENIED" });
    const res =
      request.method === "OPTIONS"
        ? new Response(null, {
            status: 204,
            headers: {
              "Access-Control-Allow-Methods":
                pathname === "/comments" ? "GET, POST" : "POST, DELETE",
              "Access-Control-Allow-Headers": "Content-Type, Authorization",
            },
          })
        : await route(request, env);
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
    return res;
  },
};
