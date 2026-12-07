CREATE TABLE comment_article_access (
  article_id TEXT PRIMARY KEY NOT NULL,
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1))
);
