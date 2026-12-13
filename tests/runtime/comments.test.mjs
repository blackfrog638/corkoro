import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  listPublicComments,
  submitComment,
} from "../../dist/apps/api/src/comments.js";

import worker from "../../dist/apps/api/src/worker.js";

function database(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(
    readFileSync(
      new URL("../../apps/api/migrations/0001_comments.sql", import.meta.url),
      "utf8",
    ),
  );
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
  sqlite.exec(
    readFileSync(
      new URL(
        "../../apps/api/migrations/0004_article_access.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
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
  sqlite.exec(
    readFileSync(
      new URL("../../apps/api/migrations/0002_reviews.sql", import.meta.url),
      "utf8",
    ),
  );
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
  const { db } = database(t);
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
  sqlite.exec(
    readFileSync(
      new URL("../../apps/api/migrations/0002_reviews.sql", import.meta.url),
      "utf8",
    ),
  );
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
    });
  await run(["list", "--origin", origin + "/other"], 2);
  await run(["list", "--origin", "https://example.invalid"], 2);
  assert.equal(requests, 0);
  const target = ["--origin", origin];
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
  sqlite.exec(
    readFileSync(
      new URL("../../apps/api/migrations/0003_visibility.sql", import.meta.url),
      "utf8",
    ),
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
