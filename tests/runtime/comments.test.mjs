import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrateLocalDatabase } from "../../dist/apps/api/src/local-database.js";
import {
  listPublicComments,
  submitComment,
} from "../../dist/apps/api/src/comments.js";

import worker from "../../dist/apps/api/src/worker.js";

function database(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec("BEGIN");
  migrateLocalDatabase(sqlite);
  sqlite.exec("COMMIT");
  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {
        bind(...values) {
          return {
            run: async () => stmt.run(...values),
            all: async () => ({ results: stmt.all(...values) }),
          };
        },
      };
    },
  };
  return { sqlite, db };
}

test("comment migration, submission and public keyset pages", async (t) => {
  const { sqlite, db } = database(t);
  const input = {
    articleId: "article-1",
    displayName: " 匿名 ",
    body: "访客原文 ' ?",
    email: "example@example.org",
  };
  for (const invalid of [
    { status: "approved" },
    { body: " " },
    { email: "invalid" },
    { articleId: "../outside" },
  ])
    await assert.rejects(submitComment(db, { ...input, ...invalid }));
  await submitComment(db, input);
  assert.deepEqual(
    await listPublicComments(db, { articleId: input.articleId }),
    [],
  );
  assert.equal(
    sqlite.prepare("SELECT status FROM comments").get().status,
    "pending",
  );
  await submitComment(db, { ...input, email: undefined });
  await submitComment(db, { ...input, articleId: "article-2" });
  await submitComment(db, input);
  sqlite.exec(
    "UPDATE comments SET status='approved' WHERE id <= 3; UPDATE comments SET status='rejected' WHERE id=4",
  );
  const [first] = await listPublicComments(db, {
    articleId: input.articleId,
    limit: 1,
  });
  assert.deepEqual(first, {
    id: 1,
    articleId: input.articleId,
    displayName: "匿名",
    body: input.body,
    createdAt: first.createdAt,
  });
  const rest = await listPublicComments(db, {
    articleId: input.articleId,
    after: first.id,
  });
  assert.deepEqual(
    rest.map((c) => c.id),
    [2],
  );
  await assert.rejects(
    listPublicComments(db, { articleId: input.articleId, limit: 0 }),
  );
});

test("Worker routes guard writes and return only moderated public fields", async (t) => {
  const { sqlite, db } = database(t);
  const env = {
    COMMENT_ARTICLES: ["a"],
    COMMENT_LIMITER: {
      limit: async ({ key }) => ({ success: key === "192.0.2.1" }),
    },
    DB: db,
  };
  const url = "https://local.invalid/comments";
  const post = (body, ip = "192.0.2.1") =>
    worker.fetch(
      new Request(url, {
        method: "POST",
        headers: { "content-type": "application/json", "CF-Connecting-IP": ip },
        body: JSON.stringify(body),
      }),
      env,
    );
  const get = (q) => worker.fetch(new Request(url + "?" + q), env);
  const input = {
    articleId: "a",
    displayName: "Alice",
    body: "Hello",
    email: "visitor@example.org",
  };
  assert.equal((await post({ ...input, status: "approved" })).status, 400);
  assert.equal((await post({ ...input, articleId: "private" })).status, 404);
  assert.equal((await post(input, "192.0.2.2")).status, 429);
  assert.equal((await post({ ...input, body: "a".repeat(33000) })).status, 413);
  assert.equal((await post(input)).status, 202);
  assert.equal(
    sqlite.prepare("SELECT email FROM comments WHERE id=1").get().email,
    input.email,
  );
  assert.deepEqual(await (await get("articleId=a")).json(), { comments: [] });
  sqlite.exec("UPDATE comments SET status='approved'");
  const { comments } = await (await get("articleId=a")).json();
  assert.equal(comments.length, 1);
  assert.deepEqual(Object.keys(comments[0]).sort(), [
    "articleId",
    "body",
    "createdAt",
    "displayName",
    "id",
  ]);
  assert.equal((await get("articleId=a&limit=1&limit=2")).status, 400);
  env.COMMENT_LIMITER.limit = async () => {
    sqlite.prepare("INSERT INTO comment_article_access VALUES (?,0)").run("a");
    return { success: true };
  };
  assert.equal((await post(input)).status, 404);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM comments").get().n, 1);
  sqlite
    .prepare("DELETE FROM comment_article_access WHERE article_id=?")
    .run("a");
  env.COMMENT_ARTICLES = [];
  assert.equal((await get("articleId=a")).status, 404);
});
import admin from "../../dist/apps/api/src/admin.js";
import { randomBytes, createHash } from "node:crypto";

test("isolated admin entry authenticates, records a single decision and tolerates retries", async (t) => {
  const { sqlite, db } = database(t);
  const token = randomBytes(32).toString("base64url");
  const env = {
    DB: db,
    ADMIN_TOKEN_SHA256: createHash("sha256").update(token).digest("hex"),
  };
  function call(path = "", method = "GET", key = token, bindings = env) {
    return admin.fetch(
      new Request("https://admin.invalid/admin/comments" + path, {
        method,
        headers: { Authorization: "Bearer " + key },
      }),
      bindings,
    );
  }
  for (let i = 0; i < 2; i++)
    await submitComment(db, {
      articleId: "stable",
      body: "hello",
      displayName: "test",
      email: "private@example.org",
    });
  assert.equal((await call("", "GET", "")).status, 401);
  assert.equal(
    (await call("/1/approve", "POST", randomBytes(32).toString("base64url")))
      .status,
    401,
  );
  assert.equal((await call("", "GET", token, { DB: db })).status, 401);
  assert.equal(
    (
      await worker.fetch(new Request("https://public.invalid/admin/comments"), {
        DB: db,
      })
    ).status,
    404,
  );
  const queue = await (await call()).json();
  assert.deepEqual(
    queue.comments.map((c) => c.id),
    [1, 2],
  );
  assert.equal("email" in queue.comments[0], false);
  assert.equal((await call("/1/approve", "POST")).status, 200);
  assert.equal((await call("/1/approve", "POST")).status, 200);
  assert.equal((await call("/1/reject", "POST")).status, 409);
  assert.equal((await call("/2/reject", "POST")).status, 200);
  assert.equal((await call("/3/reject", "POST")).status, 404);
  assert.deepEqual(await (await call()).json(), { comments: [] });
  assert.deepEqual(
    (await listPublicComments(db, { articleId: "stable" })).map((c) => c.id),
    [1],
  );
  assert.deepEqual(
    sqlite
      .prepare("SELECT decision FROM comment_reviews ORDER BY comment_id")
      .all()
      .map((r) => r.decision),
    ["approved", "rejected"],
  );
});
test("missing review migration cannot publish an unaudited comment", async (t) => {
  const { sqlite, db } = database(t);
  sqlite.exec("DROP TABLE comment_reviews");
  await submitComment(db, {
    articleId: "a",
    displayName: "visitor",
    body: "text",
  });
  const token = randomBytes(32).toString("base64url");
  const response = await admin.fetch(
    new Request("https://admin.invalid/admin/comments/1/approve", {
      method: "POST",
      headers: { authorization: "Bearer " + token },
    }),
    {
      DB: db,
      ADMIN_TOKEN_SHA256: createHash("sha256").update(token).digest("hex"),
    },
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await listPublicComments(db, { articleId: "a" }), []);
});
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

test("moderation CLI uses an explicit origin and verifies Worker decisions", async (t) => {
  const { sqlite, db } = database(t);
  const token = randomBytes(32).toString("base64url");
  const bindings = {
    DB: db,
    ADMIN_TOKEN_SHA256: createHash("sha256").update(token).digest("hex"),
  };
  let requests = 0,
    loseReply = false;
  let mismatch = false;
  const server = createServer(async (req, res) => {
    requests++;
    const response = await admin.fetch(
      new Request(origin + req.url, {
        method: req.method,
        ...(req.method === "PUT" || req.method === "POST"
          ? { body: req, duplex: "half" }
          : {}),
        headers: { authorization: req.headers.authorization },
      }),
      bindings,
    );
    if (loseReply) {
      loseReply = false;
      res.destroy();
      return;
    }
    res.writeHead(response.status);
    res.end(
      mismatch
        ? JSON.stringify({ id: 999, status: "approved" })
        : await response.text(),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  const cli = fileURLToPath(
    new URL("../../dist/tools/cli/src/main.js", import.meta.url),
  );
  async function run(args, exit = 0) {
    let result;
    try {
      result = await promisify(execFile)(
        process.execPath,
        [cli, "comments", ...args, "--json"],
        {
          env: {
            ...process.env,
            CORKORO_ADMIN_ORIGIN: origin,
            CORKORO_ADMIN_TOKEN: token,
          },
        },
      );
      assert.equal(exit, 0);
    } catch (e) {
      assert.equal(e.code, exit);
      result = e;
    }
    assert.equal(result.stdout.includes(token), false);
    const value = JSON.parse(result.stdout);
    assert.equal(value.exitCode, exit);
    return value;
  }
  for (let i = 0; i < 2; i++)
    await submitComment(db, {
      articleId: "a",
      displayName: "visitor",
      body: "text",
      annotation: { quote: "读者选文", block: 0, start: 2 },
    });
  await run(["list", "--origin", origin + "/other"], 2);
  await run(["list", "--origin", "https://example.invalid"], 2);
  assert.equal(requests, 0);
  const target = ["--origin", origin];
  assert.equal(
    (await run(["list", ...target])).data.comments[0].annotation.quote,
    "读者选文",
  );
  assert.deepEqual(
    (await run(["list", "--after", "1", ...target])).data.comments.map(
      (c) => c.id,
    ),
    [2],
  );
  mismatch = true;
  await run(["approve", "1", ...target], 5);
  mismatch = false;
  loseReply = true;
  await run(["approve", "1", ...target], 5);
  assert.equal(
    (await run(["approve", "1", ...target])).data.status,
    "approved",
  );
  const batch = (input, exit = 0) =>
    run(["articles", JSON.stringify(input), ...target], exit);
  const ids = ["a", "b"];
  await batch({ ids: ["a", "a"] }, 2);
  assert.deepEqual(
    (await batch({ ids })).data.articles.map((x) => x.count),
    [1, 0],
  );
  for (const enabled of [true, false]) {
    const expected = ids.map((articleId, i) => ({
      articleId,
      count: i ? 0 : 1,
      enabled,
    }));
    assert.deepEqual((await batch({ ids, enabled })).data.articles, expected);
    assert.deepEqual((await batch({ ids })).data.articles, expected);
  }
  const article = "article-a";
  assert.equal(
    (await run(["article-status", article, ...target])).data.enabled,
    false,
  );
  for (const action of ["open-article", "close-article", "open-article"]) {
    assert.equal(
      (await run([action, article, ...target])).data.enabled,
      action === "open-article",
    );
    const response = await worker.fetch(
      new Request("https://public.invalid/comments?articleId=" + article),
      { DB: db, COMMENT_ARTICLES: [] },
    );
    assert.equal(response.status, action === "open-article" ? 200 : 404);
    const submission = await worker.fetch(
      new Request("https://public.invalid/comments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "127.0.0.1",
        },
        body: JSON.stringify({
          articleId: article,
          displayName: "Alice",
          body: "hi",
        }),
      }),
      {
        DB: db,
        COMMENT_ARTICLES: [],
        COMMENT_LIMITER: { limit: async () => ({ success: true }) },
      },
    );
    assert.equal(submission.status, action === "open-article" ? 202 : 404);
  }
  for (const row of sqlite
    .prepare("SELECT id FROM comments WHERE article_id=?")
    .all(article))
    await run(["reject", String(row.id), ...target]);
  await run(["hide", "2", ...target], 4);
  await run(["hide", "1", ...target]);
  await run(["hide", "1", ...target]);
  await run(["approve", "1", ...target]);
  assert.equal(
    sqlite.prepare("SELECT count(*) n FROM public_comments").get().n,
    0,
  );
  assert.equal(
    (await run(["list", "--status", "hidden", ...target])).data.comments[0].id,
    1,
  );
  await run(["unhide", "1", ...target]);
  assert.equal(sqlite.prepare("SELECT id FROM public_comments").get().id, 1);
  await run(["reject", "1", ...target], 4);
  assert.equal((await run(["reject", "2", ...target])).data.status, "rejected");
  assert.deepEqual((await run(["list", ...target])).data.comments, []);
});

test("public comments CORS permits the configured site and rejects foreign writes", async () => {
  const site = "https://blog.example.org",
    env = { COMMENT_SITE_ORIGIN: site, COMMENT_ARTICLES: [] };
  const req = (method, origin) =>
    worker.fetch(
      new Request("https://api.example.org/comments", {
        method,
        headers: { origin },
      }),
      env,
    );
  const preflight = await req("OPTIONS", site);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), site);
  assert.match(
    preflight.headers.get("access-control-allow-headers"),
    /content-type/i,
  );
  const failure = await req("GET", site);
  assert.equal(failure.status, 400);
  assert.equal(failure.headers.get("access-control-allow-origin"), site);
  const denied = await req("POST", "https://other.example.org");
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

function publicService(t) {
  const { sqlite, db } = database(t);
  const site = "https://blog.example.org";
  const env = {
    DB: db,
    COMMENT_SITE_ORIGIN: site,
    COMMENT_ARTICLES: ["a", "b"],
    COMMENT_LIMITER: { limit: async () => ({ success: true }) },
  };
  const call = (path, method = "GET", body, token, origin = site) =>
    worker.fetch(
      new Request("https://api.example.org" + path, {
        method,
        headers: {
          origin,
          "CF-Connecting-IP": "192.0.2.1",
          "Content-Type": "application/json",
          ...(token && { Authorization: "Bearer " + token }),
        },
        body: JSON.stringify(body),
      }),
      env,
    );
  const post = (data, token) =>
    call(
      "/comments",
      "POST",
      { articleId: "a", body: "hello", ...data },
      token,
    );
  const get = async (token, after = 0) =>
    (
      await call(
        "/comments?articleId=a&after=" + after,
        "GET",
        undefined,
        token,
      )
    ).json();
  return { sqlite, env, site, call, get, post };
}

test("anonymous guest comments and replies need no email and remain pending until approved", async (t) => {
  const { sqlite, get, post } = publicService(t);
  const guest = { displayName: "匿名" };
  assert.equal((await post(guest)).status, 202);
  assert.deepEqual((await get()).comments, []);
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (1,'approved')",
  );
  assert.equal((await post({ ...guest, parentId: 1 })).status, 202);
  const visible = (await get()).comments;
  assert.equal(visible.length, 1);
  assert.equal(visible[0].displayName, "匿名");
  assert.equal("githubId" in visible[0], false);
  assert.equal("avatar" in visible[0], false);
});

test("annotations cap Unicode text, share moderation and never bypass article access or throttling", async (t) => {
  const { sqlite, env, get, post } = publicService(t);
  const annotation = { quote: "🍃".repeat(119) + "雨", block: 0, start: 7 };
  const guest = { displayName: "匿名", annotation };
  for (const invalid of [
    null,
    {},
    "text",
    [annotation],
    { ...annotation, end: 9999 },
    { ...annotation, start: -1 },
    { ...annotation, start: 0.5 },
    { ...annotation, block: "0" },
    { ...annotation, block: Number.MAX_SAFE_INTEGER + 1 },
    ...[
      "",
      "  ",
      "\u200b",
      "前\n后",
      "前\0后",
      "前\u202e后",
      "\ud800",
      "字".repeat(121),
      annotation.quote + "多",
    ].map((quote) => ({ ...annotation, quote })),
  ])
    assert.equal((await post({ ...guest, annotation: invalid })).status, 400);
  assert.equal((await post({ ...guest, articleId: "closed" })).status, 404);
  env.COMMENT_LIMITER.limit = async () => ({ success: false });
  assert.equal((await post(guest)).status, 429);
  env.COMMENT_LIMITER.limit = async () => ({ success: true });
  assert.equal((await post(guest)).status, 202);
  assert.deepEqual((await get()).comments, []);
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (1,'approved')",
  );
  assert.deepEqual((await get()).comments[0].annotation, annotation);
  assert.equal((await post({ ...guest, parentId: 1 })).status, 400);
  assert.equal(
    (await post({ displayName: "回复者", parentId: 1 })).status,
    202,
  );
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (2,'approved'); UPDATE comments SET hidden=1 WHERE id=1",
  );
  const visible = (await get()).comments;
  assert.equal(visible.length, 1);
  assert.equal("annotation" in visible[0], false);
  assert.equal("parentId" in visible[0], false);
  sqlite.exec("UPDATE comments SET hidden=0 WHERE id=1");
  assert.deepEqual((await get()).comments[0].annotation, annotation);
});

test("replies require a visible parent in the same article at insertion and redact hidden references", async (t) => {
  const { sqlite, env, get, post } = publicService(t);
  const guest = {
    displayName: "访客",
    avatar: "fox",
    email: "visitor@example.org",
  };
  for (const patch of [
    { parentId: 0 },
    { parentId: "1" },
    { avatar: "https://example.org" },
    { avatar: "github" },
    { githubId: 1 },
  ])
    assert.equal((await post({ ...guest, ...patch })).status, 400);
  assert.equal((await post(guest)).status, 202);
  const reply = { ...guest, parentId: 1 };
  assert.equal((await post(reply)).status, 409);
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (1,'approved')",
  );
  assert.equal((await post({ ...reply, articleId: "b" })).status, 409);
  assert.equal((await post({ ...reply, parentId: 999 })).status, 409);
  assert.equal((await post(reply)).status, 202);
  assert.equal((await get()).comments.length, 1);
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (2,'approved')",
  );
  const page = await get(undefined, 1);
  assert.equal(page.comments[0].parentId, 1);
  assert.equal(page.comments[0].avatar, "fox");
  assert.equal("email" in page.comments[0], false);
  assert.equal((await post({ ...reply, parentId: 2 })).status, 202);
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (3,'rejected')",
  );
  assert.equal((await post({ ...reply, parentId: 3 })).status, 409);
  env.COMMENT_LIMITER.limit = async () => {
    sqlite.exec("UPDATE comments SET hidden=1 WHERE id=1");
    return { success: true };
  };
  assert.equal((await post(reply)).status, 409);
  const visible = (await get()).comments;
  assert.deepEqual(
    visible.map((c) => c.id),
    [2],
  );
  assert.equal("parentId" in visible[0], false);
  sqlite.exec("UPDATE comments SET hidden=0 WHERE id=1");
  assert.deepEqual(await get(undefined, 1), page);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM comments").get().n, 3);
});

test("GitHub exchange validates origin and PKCE, keeps tokens private and revokes comment sessions", async (t) => {
  const { sqlite, site, env, call, get, post } = publicService(t);
  const path = "/auth/github";
  const input = {
    code: "temporary",
    verifier: "a".repeat(43),
    redirectUri: site + "/blog/assets/comment-login.html",
  };
  const exchange = (data = input, origin = site) =>
    call(path, "POST", data, undefined, origin);
  assert.equal((await exchange()).status, 404);
  env.GITHUB_CLIENT_ID = "client";
  assert.deepEqual(await get(), { comments: [] });
  env.GITHUB_CLIENT_SECRET = "test-only";
  assert.deepEqual(await get(), { comments: [], githubClientId: "client" });
  const preflight = await call(path, "OPTIONS");
  assert.match(
    preflight.headers.get("Access-Control-Allow-Headers"),
    /Authorization/,
  );
  assert.match(preflight.headers.get("Access-Control-Allow-Methods"), /DELETE/);
  let requests = 0;
  const profile = { id: 42, login: "octo" };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests++;
    assert.equal(init.redirect, "error");
    if (url === "https://github.com/login/oauth/access_token") {
      assert.equal(init.body.get("client_secret"), env.GITHUB_CLIENT_SECRET);
      assert.equal(init.body.get("code_verifier"), input.verifier);
      assert.equal(init.body.get("redirect_uri"), input.redirectUri);
      if (init.body.get("code") === "bad")
        return Response.json({ error: "bad_verification_code" });
      return Response.json({ access_token: "private-token" });
    }
    assert.equal(url, "https://api.github.com/user");
    assert.equal(init.headers.Authorization, "Bearer private-token");
    return Response.json({
      ...profile,
      email: "private@example.org",
      avatar_url: "https://fake.invalid",
    });
  });
  assert.equal((await exchange(input, "https://foreign.example")).status, 403);
  assert.equal((await exchange({ ...input, verifier: "" })).status, 400);
  assert.equal(
    (
      await exchange({
        ...input,
        redirectUri: "https://evil.example/assets/comment-login.html",
      })
    ).status,
    401,
  );
  env.COMMENT_LIMITER.limit = async () => ({ success: false });
  assert.equal((await exchange()).status, 429);
  assert.equal(requests, 0);
  env.COMMENT_LIMITER.limit = async () => ({ success: true });
  assert.equal((await exchange({ ...input, code: "bad" })).status, 401);
  const session = await (await exchange()).json();
  assert.deepEqual(Object.keys(session), ["token"]);
  assert.match(session.token, /^[\w-]{43}$/);
  assert.deepEqual((await get(session.token)).viewer, profile);
  const saved = sqlite.prepare("SELECT * FROM comment_sessions").get();
  assert.notEqual(saved.token_hash, session.token);
  assert.doesNotMatch(JSON.stringify(saved), /private-token|private@example/);
  assert.equal(
    (await post({ avatar: "github", displayName: "forged" }, session.token))
      .status,
    400,
  );
  assert.equal((await post({ avatar: "github" }, "a".repeat(43))).status, 401);
  const annotation = { quote: "路边的花", block: 2, start: 0 };
  assert.equal(
    (
      await post(
        { annotation: { ...annotation, quote: "x".repeat(121) } },
        session.token,
      )
    ).status,
    400,
  );
  assert.equal(
    (await post({ avatar: "github", annotation }, session.token)).status,
    202,
  );
  assert.equal(
    sqlite.prepare("SELECT email FROM comments WHERE id=1").get().email,
    null,
  );
  assert.deepEqual((await get()).comments, []);
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES(1,'approved')",
  );
  const reply = { avatar: "leaf", parentId: 1, email: "contact@example.org" };
  assert.equal(
    (await post({ ...reply, email: "bad" }, session.token)).status,
    400,
  );
  assert.equal((await post(reply, session.token)).status, 202);
  assert.equal(
    sqlite.prepare("SELECT email FROM comments WHERE id=2").get().email,
    reply.email,
  );
  sqlite.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES(2,'approved')",
  );
  const published = await get();
  assert.deepEqual(published.comments[0].annotation, annotation);
  assert.deepEqual(
    published.comments.map((c) => [
      c.displayName,
      c.githubId,
      c.avatar,
      c.parentId,
    ]),
    [
      ["octo", 42, "github", undefined],
      ["octo", 42, "leaf", 1],
    ],
  );
  assert.doesNotMatch(
    JSON.stringify(published),
    /test-only|private-token|email|viewer|hidden|status|token|fake|contact@example/,
  );
  assert.equal(
    (await call(path, "DELETE", undefined, session.token)).status,
    200,
  );
  assert.equal((await post({ avatar: "github" }, session.token)).status, 401);
  assert.equal(
    sqlite.prepare("SELECT count(*) n FROM comment_sessions").get().n,
    0,
  );
  const another = await (await exchange()).json();
  sqlite.exec("UPDATE comment_sessions SET expires_at=0");
  assert.equal((await post({}, another.token)).status, 401);
  assert.equal((await get(another.token)).viewer, undefined);
  assert.equal((await post({ displayName: "octo" })).status, 202);
  assert.equal(
    sqlite.prepare("SELECT github_id FROM comments WHERE id=3").get().github_id,
    null,
  );
});
