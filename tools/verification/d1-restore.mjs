import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

// Inputs are trusted Wrangler SQL exports. Keep visitor fields out of diagnostics.
function inspect(path) {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(path, "utf8"));
    if (
      db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get()
    )
      throw new Error("integrity");
    const all = (sql) => db.prepare(sql).all();
    const comments = all("SELECT * FROM comments ORDER BY id");
    const reviews = all("SELECT * FROM comment_reviews ORDER BY comment_id");
    const visible = all("SELECT * FROM public_comments ORDER BY id");
    const published = comments.filter(
      (c) => c.status === "approved" && !c.hidden,
    );
    const articlesById = new Map(published.map((c) => [c.id, c.article_id]));
    const approved = published.map((c) => ({
      id: c.id,
      articleId: c.article_id,
      displayName: c.display_name,
      body: c.body,
      createdAt: c.created_at,
      ...("parent_id" in c && {
        parentId:
          articlesById.get(c.parent_id) === c.article_id ? c.parent_id : null,
        githubId: c.github_id,
        avatar: c.avatar,
      }),
      ...("annotation" in c && { annotation: c.annotation }),
    }));
    if (JSON.stringify(visible) !== JSON.stringify(approved))
      throw new Error("visibility");
    const mismatch = db
      .prepare(
        "SELECT 1 FROM comment_reviews r LEFT JOIN comments c ON c.id=r.comment_id WHERE c.status IS NOT r.decision LIMIT 1",
      )
      .get();
    if (mismatch) throw new Error("reviews");
    const schema = all(
      "SELECT type,name,sql FROM sqlite_schema WHERE tbl_name IN ('comments','comment_reviews','public_comments','comment_article_access','comment_sessions') ORDER BY name",
    );
    const migrations = all("SELECT * FROM d1_migrations ORDER BY id");
    const sequence =
      db.prepare("SELECT seq FROM sqlite_sequence WHERE name='comments'").get()
        ?.seq ?? 0;
    const inserted = db
      .prepare(
        "INSERT INTO comments(article_id,display_name,body) VALUES ('restore-probe','probe','probe')",
      )
      .run();
    if (inserted.lastInsertRowid !== sequence + 1) throw new Error("sequence");
    db.prepare(
      "INSERT INTO comment_reviews(comment_id,decision) VALUES (?,'approved')",
    ).run(inserted.lastInsertRowid);
    if (
      !db
        .prepare("SELECT id FROM public_comments WHERE id=?")
        .get(inserted.lastInsertRowid)
    )
      throw new Error("trigger");
    const articles = schema.some((row) => row.name === "comment_article_access")
      ? all("SELECT * FROM comment_article_access ORDER BY article_id")
      : [];
    return {
      articles,
      schema,
      migrations,
      comments,
      reviews,
      visible,
      sequence,
    };
  } finally {
    db.close();
  }
}

const paths = process.argv.slice(2);
if (paths.length !== 2 || paths[0] === paths[1]) {
  console.error(
    "Usage: node tools/verification/d1-restore.mjs <source-export.sql> <restored-export.sql>",
  );
  process.exitCode = 2;
} else {
  try {
    const source = inspect(paths[0]),
      restored = inspect(paths[1]);
    for (const key of Object.keys(source))
      if (!isDeepStrictEqual(source[key], restored[key]))
        throw new Error("mismatch");
    console.log(
      JSON.stringify({
        verified: true,
        comments: source.comments.length,
        reviews: source.reviews.length,
        public: source.visible.length,
      }),
    );
  } catch {
    console.error(
      "D1 restore verification failed. Inspect the private exports locally.",
    );
    process.exitCode = 1;
  }
}
