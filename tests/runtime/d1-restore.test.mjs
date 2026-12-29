import { migrationFiles } from "../../dist/apps/api/src/local-database.js";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

test("D1 restore verification catches a changed private field or allocation watermark", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "corkoro-d1-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const schema = migrationFiles
    .map((name) =>
      readFileSync(
        new URL("../../apps/api/migrations/" + name, import.meta.url),
        "utf8",
      ),
    )
    .join("\n");
  const sql =
    schema +
    `CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT);
 INSERT INTO comments(article_id,display_name,body,email,created_at) VALUES('a','guest','private body','private@example.org','2026-11-01T00:00:00.000Z');
 INSERT INTO comment_reviews VALUES(1,'approved','2026-11-02T00:00:00.000Z');
 UPDATE comments SET annotation='{"quote":"例句","block":0,"start":0}' WHERE id=1;
 INSERT INTO comments(article_id,display_name,body,github_id,avatar,parent_id,status,created_at) VALUES('a','octo','reply',42,'github',1,'approved','2026-11-02T00:00:00.000Z');
 INSERT INTO comment_article_access VALUES('a', 1);
 UPDATE sqlite_sequence SET seq=9 WHERE name='comments';`;
  const a = join(dir, "source.sql"),
    b = join(dir, "restored.sql");
  writeFileSync(a, sql);
  for (const [extra, code] of [
    ["", 0],
    ["UPDATE comments SET email=NULL;", 1],
    ["UPDATE comments SET avatar='cat';", 1],
    ["UPDATE comments SET parent_id=NULL;", 1],
    ["UPDATE comments SET annotation=NULL;", 1],
    ["UPDATE sqlite_sequence SET seq=8 WHERE name='comments';", 1],
    ["UPDATE comment_article_access SET enabled=0;", 1],
    ["UPDATE comments SET hidden=1;", 1],
    ["DROP TRIGGER apply_comment_review;", 1],
  ]) {
    writeFileSync(b, sql + extra);
    const r = spawnSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("../../tools/verification/d1-restore.mjs", import.meta.url),
        ),
        a,
        b,
      ],
      { encoding: "utf8" },
    );
    assert.equal(r.status, code, r.stderr);
    assert.doesNotMatch(
      r.stdout + r.stderr,
      /private body|private@example.org/,
    );
  }
});
