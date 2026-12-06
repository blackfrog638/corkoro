ALTER TABLE comments ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0
  CHECK (hidden = 0 OR (hidden = 1 AND status = 'approved'));

DROP VIEW public_comments;
CREATE VIEW public_comments AS
  SELECT id, article_id AS articleId, display_name AS displayName,
         body, created_at AS createdAt
  FROM comments WHERE status = 'approved' AND hidden = 0;
