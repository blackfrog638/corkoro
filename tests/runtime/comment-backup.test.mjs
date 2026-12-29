import assert from "node:assert/strict";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { createHash, randomBytes } from "node:crypto";
import {
  migrateLocalDatabase,
  migrationFiles,
} from "../../dist/apps/api/src/local-database.js";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("CLI restores a consistent private archive to a fresh database", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "comments-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = (name) => join(dir, name);
  const source = new DatabaseSync(path("source"));
  source.exec("BEGIN");
  migrateLocalDatabase(source);
  source.exec("COMMIT");
  for (const id of [1, 2, 3, 8])
    source
      .prepare(
        "INSERT INTO comments(id,article_id,display_name,body,email) VALUES(?, 'stable','访客','留言','private@example.org')",
      )
      .run(id);
  source.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (2,'approved'),(3,'rejected'); UPDATE comments SET hidden=1 WHERE id=2; DELETE FROM comments WHERE id=8; INSERT INTO comment_article_access VALUES ('saved',0),('stable',1)",
  );
  source.exec(`UPDATE comments SET avatar='whale' WHERE id=1;
    UPDATE comments SET parent_id=2,display_name='octo',github_id=42,avatar='github',email=NULL WHERE id=3;
    INSERT INTO comment_sessions VALUES('private-hash',42,'octo',9999999999999)`);
  const annotation = { quote: "久别重逢", block: 5, start: 3 };
  source
    .prepare("UPDATE comments SET annotation=? WHERE id=2")
    .run(JSON.stringify(annotation));
  source.close();
  const cli = fileURLToPath(
    new URL("../../dist/tools/cli/src/main.js", import.meta.url),
  );
  function run(action, db, file, code = 0) {
    const r = spawnSync(
      process.execPath,
      [
        cli,
        "comments",
        action,
        "--db",
        path(db),
        "--file",
        path(file),
        "--json",
      ],
      { encoding: "utf8" },
    );
    assert.equal(r.status, code, r.stdout + r.stderr);
    assert.equal(JSON.parse(r.stdout).exitCode, code);
    assert.ok(!r.stdout.includes("private@example.org"));
  }
  run("export", "source", "backup");
  const archive = JSON.parse(readFileSync(path("backup")));
  assert.equal(archive.format, "corkoro-comments-v5");
  assert.deepEqual(archive.comments[1].annotation, annotation);
  assert.equal(archive.comments[0].avatar, "whale");
  assert.equal(archive.comments[2].githubId, 42);
  assert.equal(archive.comments[2].parentId, 2);
  assert.doesNotMatch(JSON.stringify(archive), /private-hash/);
  run("export", "source", "backup", 4);
  run("restore", "restored", "backup");
  run("restore", "restored", "backup", 4);
  run("export", "restored", "again");
  assert.deepEqual(
    JSON.parse(readFileSync(path("again"))),
    JSON.parse(readFileSync(path("backup"))),
  );
  const db = new DatabaseSync(path("restored"));
  assert.equal(
    db.prepare("SELECT count(*) n FROM comment_sessions").get().n,
    0,
  );
  assert.equal(
    db.prepare("PRAGMA application_id").get().application_id,
    0x434f524b,
  );
  assert.equal(
    db.prepare("PRAGMA user_version").get().user_version,
    migrationFiles.length,
  );
  assert.equal(
    db
      .prepare("SELECT enabled FROM comment_article_access WHERE article_id=?")
      .get("saved").enabled,
    0,
  );
  assert.deepEqual(
    db
      .prepare("SELECT id FROM public_comments")
      .all()
      .map((r) => r.id),
    [],
  );
  assert.equal(
    db
      .prepare(
        "INSERT INTO comments(article_id,display_name,body) VALUES('stable','a','b')",
      )
      .run().lastInsertRowid,
    9,
  );
  db.close();
  await verifyRestoredService(path("restored"));
  await verifyRestoredService(path("restored"), "http://127.0.0.1:4321");
  for (const version of [1, 2, 3, 4]) {
    const legacy = JSON.parse(readFileSync(path("backup")));
    legacy.format = "corkoro-comments-v" + version;
    if (version < 3) delete legacy.articles;
    for (const row of legacy.comments) {
      delete row.annotation;
      if (version === 4) continue;
      delete row.parentId;
      delete row.avatar;
      delete row.githubId;
    }
    if (version === 1) for (const row of legacy.comments) delete row.hidden;
    const name = "legacy-" + version;
    writeFileSync(path(name), JSON.stringify(legacy));
    run("restore", name + "-db", name);
    const restored = new DatabaseSync(path(name + "-db"));
    try {
      assert.equal(
        restored
          .prepare("SELECT COUNT(*) AS n FROM comment_article_access")
          .get().n,
        version >= 3 ? 2 : 0,
      );
      assert.equal(
        restored.prepare("SELECT COUNT(*) AS n FROM public_comments").get().n,
        version === 1 ? 1 : 0,
      );
    } finally {
      restored.close();
    }
  }
  const invalid = JSON.parse(readFileSync(path("backup")));
  for (const patch of [
    { parentId: 1 },
    { parentId: 3 },
    { articleId: "other" },
    { avatar: "url" },
    { githubId: null },
    { annotation },
    { annotation: undefined },
    { parentId: null, annotation: { ...annotation, quote: "字".repeat(121) } },
  ]) {
    const modified = structuredClone(archive);
    Object.assign(modified.comments[2], patch);
    writeFileSync(path("bad"), JSON.stringify(modified));
    run("restore", "absent", "bad", 4);
  }
  invalid.comments[1].decision = "rejected";
  writeFileSync(path("bad"), JSON.stringify(invalid));
  run("restore", "absent", "bad", 4);
  assert.equal(existsSync(path("absent")), false);
  writeFileSync(path("stale-wal"), "orphan");
  run("restore", "stale", "backup", 4);
  assert.equal(existsSync(path("stale")), false);
});

async function verifyRestoredService(database, loginOrigin = "") {
  const token = randomBytes(32).toString("base64url");
  const service = spawn(
    process.execPath,
    [
      fileURLToPath(new URL("../../tools/comments-local.mjs", import.meta.url)),
      "--database",
      database,
      "--ephemeral-ports",
    ],
    {
      env: {
        ...process.env,
        CORKORO_LOCAL_SITE_ORIGIN: loginOrigin,
        GITHUB_CLIENT_ID: "local-client",
        GITHUB_CLIENT_SECRET: "test-only",
        CORKORO_LOCAL_TOKEN_SHA256: createHash("sha256")
          .update(token)
          .digest("hex"),
      },
      timeout: 30000,
    },
  );
  const stopped = once(service, "close");
  let stderr = "";
  service.stderr.setEncoding("utf8").on("data", (s) => (stderr += s));
  try {
    const urls = {};
    for await (const line of createInterface({ input: service.stdout })) {
      const { service: name, port } = JSON.parse(line);
      urls[name] = "http://127.0.0.1:" + port;
      if (urls.public && urls.admin) break;
    }
    assert.ok(urls.public && urls.admin, stderr);
    const read = (id) => fetch(urls.public + "/comments?articleId=" + id);
    assert.equal((await read("saved")).status, 404);
    if (loginOrigin) {
      const request = (origin) =>
        fetch(urls.public + "/comments?articleId=stable", {
          headers: { origin },
        });
      assert.deepEqual(await (await request(loginOrigin)).json(), {
        comments: [],
        githubClientId: "local-client",
      });
      assert.equal((await request("http://127.0.0.1:4322")).status, 403);
      return;
    }
    assert.deepEqual(await (await read("stable")).json(), { comments: [] });
    const response = await fetch(urls.public + "/comments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        articleId: "stable",
        displayName: "guest",
        body: "after restore",
      }),
    });
    assert.equal(response.status, 202);
    const queue = await fetch(urls.admin + "/admin/comments", {
      headers: { authorization: "Bearer " + token },
    });
    assert.deepEqual(
      (await queue.json()).comments.map((c) => c.id),
      [1, 9, 10],
    );
    assert.deepEqual(await (await read("stable")).json(), { comments: [] });
  } finally {
    service.kill();
    await stopped;
  }
}

test("annotation migration preserves pre-existing public comments and hidden parents", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const name of migrationFiles.slice(0, 5))
    db.exec(
      readFileSync(
        new URL("../../apps/api/migrations/" + name, import.meta.url),
        "utf8",
      ),
    );
  db.exec(`
    PRAGMA application_id=0x434f524b;
    PRAGMA user_version=5;
    INSERT INTO comments(article_id,display_name,body,status,hidden)
      VALUES ('a','guest','parent','approved',1);
    INSERT INTO comments(article_id,display_name,body,status,parent_id)
      VALUES ('a','guest','reply','approved',1);
    BEGIN IMMEDIATE;
  `);
  migrateLocalDatabase(db);
  db.exec("COMMIT");
  assert.deepEqual(
    db
      .prepare("SELECT id,body,parentId,annotation FROM public_comments")
      .all()
      .map((row) => ({ ...row })),
    [{ id: 2, body: "reply", parentId: null, annotation: null }],
  );
  const update = db.prepare("UPDATE comments SET annotation=? WHERE id=?");
  const anchor = { quote: "文".repeat(120), block: 1, start: 0 };
  assert.throws(() =>
    update.run(JSON.stringify({ ...anchor, quote: anchor.quote + "字" }), 1),
  );
  assert.throws(() => update.run(JSON.stringify(anchor), 2));
  update.run(JSON.stringify(anchor), 1);
  db.exec("UPDATE comments SET hidden=0 WHERE id=1");
  assert.deepEqual(
    JSON.parse(
      db.prepare("SELECT annotation FROM public_comments WHERE id=1").get()
        .annotation,
    ),
    anchor,
  );
});

test("local migration rejects foreign databases and unknown schema versions", () => {
  for (const sql of [
    "CREATE TABLE unrelated(x)",
    "PRAGMA application_id=42",
    "PRAGMA application_id=0x434f524b; PRAGMA user_version=9999",
  ]) {
    const db = new DatabaseSync(":memory:");
    try {
      db.exec(sql);
      db.exec("BEGIN IMMEDIATE");
      assert.throws(() => migrateLocalDatabase(db), /专用数据库|数据库版本/);
      assert.equal(
        db.prepare("SELECT 1 FROM sqlite_schema WHERE name='comments'").get(),
        undefined,
      );
    } finally {
      db.close();
    }
  }
});
