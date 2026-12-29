import type { Annotation } from "../../../packages/api-contract/src/comments.js";

// This module is also loaded by the static callback page. Its URL follows
// the blog base path, including on project Pages sites.
const redirectUri = new URL("assets/comment-login.html", import.meta.url).href;
const namespace = (api: string) => "corkoro:comments:" + api;
export const fetchOptions = { credentials: "omit", redirect: "error" } as const;

export interface InlineDraft {
  body: string;
  parent?: { id: number; displayName: string };
  anonymous: boolean;
}
interface Draft {
  body: string;
  displayName: string;
  email: string;
  avatar: string;
  parent?: InlineDraft["parent"];
  annotation?: Annotation;
  inline?: InlineDraft;
}
interface Attempt {
  state: string;
  verifier: string;
  started: number;
  path: string;
  draft: Draft;
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export async function startLogin(api: string, clientId: string, draft: Draft) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "",
    state,
    code_challenge: base64url(new Uint8Array(challenge)),
    code_challenge_method: "S256",
  }).toString();
  const attempt: Attempt = {
    state,
    verifier,
    started: Date.now(),
    path: location.pathname,
    draft,
  };
  sessionStorage.setItem(namespace(api) + ":login", JSON.stringify(attempt));
  location.assign(url);
}

export function readSession(api: string) {
  try {
    return sessionStorage.getItem(namespace(api));
  } catch {
    return null;
  }
}

export function forgetSession(api: string) {
  try {
    sessionStorage.removeItem(namespace(api));
  } catch {
    // Storage may be blocked. The in-memory session has already been cleared.
  }
}

export function returnedDraft(
  api: string,
): { draft: Draft; error?: string } | undefined {
  try {
    const key = namespace(api) + ":return";
    const data = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (data?.path !== location.pathname) return;
    sessionStorage.removeItem(key);
    return data;
  } catch {
    return;
  }
}

async function finishLogin(api: string) {
  const query = new URLSearchParams(location.search);
  history.replaceState(null, "", location.pathname);
  const key = namespace(api);
  const attempt: Attempt | null = JSON.parse(
    sessionStorage.getItem(key + ":login") ?? "null",
  );
  if (
    !attempt ||
    query.getAll("state").length !== 1 ||
    query.get("state") !== attempt.state
  )
    throw new Error();
  sessionStorage.removeItem(key + ":login");
  const target = new URL(attempt.path, location.origin);
  if (target.origin !== location.origin) throw new Error();
  if (!attempt.draft.annotation) target.hash = "comments";
  let error: string | undefined;
  const code = query.get("code");
  if (!code || query.getAll("code").length !== 1 || query.has("error"))
    error = "未完成 GitHub 授权，你可以继续以访客身份留言。";
  else if (Date.now() - attempt.started > 600000)
    error = "登录已超时，请重新登录。";
  else {
    try {
      const res = await fetch(new URL("/auth/github", api), {
        ...fetchOptions,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ code, verifier: attempt.verifier, redirectUri }),
      });
      if (!res.ok) throw new Error();
      const { token } = await res.json();
      if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token))
        throw new Error();
      sessionStorage.setItem(key, token);
    } catch {
      error = "GitHub 登录失败，请稍后重试。";
    }
  }
  sessionStorage.setItem(
    key + ":return",
    JSON.stringify({ path: attempt.path, draft: attempt.draft, error }),
  );
  location.replace(target);
}
const callback = document.querySelector<HTMLElement>("[data-login-api]");
if (callback)
  void finishLogin(callback.dataset.loginApi!).catch(() => {
    callback.textContent = "登录请求无效，请返回文章重新登录。";
  });
