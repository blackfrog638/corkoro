import assert from "node:assert/strict";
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
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("CLI restores a consistent private archive to a fresh database", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "comments-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = (name) => join(dir, name);
  const source = new DatabaseSync(path("source"));
  for (const name of [
    "0001_comments",
    "0002_reviews",
    "0003_visibility",
    "0004_article_access",
  ])
    source.exec(
      readFileSync(
        new URL("../../apps/api/migrations/" + name + ".sql", import.meta.url),
        "utf8",
      ),
    );
  for (const id of [1, 2, 3, 8])
    source
      .prepare(
        "INSERT INTO comments(id,article_id,display_name,body,email) VALUES(?, 'stable','访客','留言','private@example.org')",
      )
      .run(id);
  source.exec(
    "INSERT INTO comment_reviews(comment_id,decision) VALUES (2,'approved'),(3,'rejected'); UPDATE comments SET hidden=1 WHERE id=2; DELETE FROM comments WHERE id=8; INSERT INTO comment_article_access VALUES ('saved',0)",
  );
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
  for (const version of [1, 2]) {
    const legacy = JSON.parse(readFileSync(path("backup")));
    legacy.format = "corkoro-comments-v" + version;
    delete legacy.articles;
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
        0,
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
  invalid.comments[1].decision = "rejected";
  writeFileSync(path("bad"), JSON.stringify(invalid));
  run("restore", "absent", "bad", 4);
  assert.equal(existsSync(path("absent")), false);
  writeFileSync(path("stale-wal"), "orphan");
  run("restore", "stale", "backup", 4);
  assert.equal(existsSync(path("stale")), false);
});
