import {
  githubProfile,
  type githubExchange,
  type GithubProfile,
} from "../../../packages/api-contract/src/comments.js";
import type { CommentDatabase } from "./comments.js";

export interface GithubEnvironment {
  DB: CommentDatabase;
  COMMENT_SITE_ORIGIN?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

export function githubClientId(env: GithubEnvironment) {
  return env.GITHUB_CLIENT_ID?.trim() &&
    env.GITHUB_CLIENT_SECRET?.trim() &&
    env.COMMENT_SITE_ORIGIN
    ? env.GITHUB_CLIENT_ID.trim()
    : undefined;
}

async function digest(token: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

async function sessionHash(request: Request) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
    request.headers.get("Authorization") ?? "",
  )?.[1];
  return token && digest(token);
}

export async function currentProfile(
  request: Request,
  env: GithubEnvironment,
): Promise<GithubProfile | undefined> {
  if (!githubClientId(env)) return;
  const hash = await sessionHash(request);
  if (!hash) return;
  const { results } = await env.DB.prepare(
    "SELECT github_id AS id, login FROM comment_sessions WHERE token_hash=? AND expires_at>?",
  )
    .bind(hash, Date.now())
    .all();
  if (results.length) return githubProfile.parse(results[0]);
}

export async function signOut(request: Request, db: CommentDatabase) {
  const hash = await sessionHash(request);
  if (hash)
    await db
      .prepare("DELETE FROM comment_sessions WHERE token_hash=?")
      .bind(hash)
      .run();
}

export async function exchangeCode(
  env: GithubEnvironment,
  input: ReturnType<typeof githubExchange.parse>,
) {
  const redirect = new URL(input.redirectUri);
  if (
    redirect.origin !== env.COMMENT_SITE_ORIGIN ||
    !(
      redirect.protocol === "https:" ||
      (redirect.protocol === "http:" && redirect.hostname === "127.0.0.1")
    ) ||
    redirect.username ||
    redirect.password ||
    redirect.search ||
    redirect.hash ||
    !redirect.pathname.endsWith("/assets/comment-login.html")
  )
    return;
  const options = {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  } as const;
  const grant = await fetch("https://github.com/login/oauth/access_token", {
    ...options,
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID!,
      client_secret: env.GITHUB_CLIENT_SECRET!,
      redirect_uri: input.redirectUri,
      code: input.code,
      code_verifier: input.verifier,
    }),
  });
  if (!grant.ok) throw new Error("GitHub unavailable");
  const { access_token } = (await grant.json()) as { access_token?: unknown };
  if (typeof access_token !== "string" || !access_token) return;
  const user = await fetch("https://api.github.com/user", {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + access_token,
      "User-Agent": "Corkoro-Comments",
    },
  });
  if (!user.ok) throw new Error("GitHub profile unavailable");
  // Keep only the public account ID and login. The GitHub token never leaves this exchange.
  const { id, login } = githubProfile.parse(await user.json());
  const token = btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  const now = Date.now();
  await env.DB.prepare("DELETE FROM comment_sessions WHERE expires_at<=?")
    .bind(now)
    .run();
  await env.DB.prepare(
    "INSERT INTO comment_sessions (token_hash,github_id,login,expires_at) VALUES (?,?,?,?)",
  )
    .bind(await digest(token), id, login, now + 2 * 60 * 60 * 1000)
    .run();
  return { token };
}
