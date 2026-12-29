import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";

// Append only. The index + 1 is the local SQLite user_version.
export const migrationFiles = [
  "0001_comments.sql",
  "0002_reviews.sql",
  "0003_visibility.sql",
  "0004_article_access.sql",
  "0005_comment_profiles_and_replies.sql",
  "0006_comment_annotations.sql",
] as const;

const applicationId = 0x434f524b;

// The caller owns the transaction so a restore can commit its data and
// application markers together. Never adopt an unmarked, nonempty database.
export function migrateLocalDatabase(db: DatabaseSync) {
  if (!db.isTransaction) throw new Error("迁移需要写事务");
  const version = Number(db.prepare("PRAGMA user_version").get()!.user_version);
  const id = db.prepare("PRAGMA application_id").get()!.application_id;
  if (
    id !== applicationId &&
    (id !== 0 ||
      version !== 0 ||
      db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get())
  )
    throw new Error("请使用 Corkoro 本地测试专用数据库");
  if (
    !Number.isInteger(version) ||
    version < 0 ||
    version > migrationFiles.length
  )
    throw new Error("未知的数据库版本");
  for (const file of migrationFiles.slice(version)) {
    db.exec(
      readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );
  }
  db.exec(
    `PRAGMA application_id = ${applicationId}; PRAGMA user_version = ${migrationFiles.length}`,
  );
}
