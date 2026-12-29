-- One optional text anchor per top-level comment. Existing rows stay unanchored.
ALTER TABLE comments ADD COLUMN annotation TEXT CHECK (
  annotation IS NULL OR (
    parent_id IS NULL AND json_valid(annotation)
    AND json_type(annotation, '$.quote') IS 'text'
    AND length(json_extract(annotation, '$.quote')) BETWEEN 1 AND 120
  )
);

DROP VIEW public_comments;
CREATE VIEW public_comments AS
  SELECT c.id, c.article_id AS articleId, c.display_name AS displayName,
         c.body, c.created_at AS createdAt, p.id AS parentId,
         c.github_id AS githubId, c.avatar, c.annotation
  FROM comments c
  LEFT JOIN comments p ON p.id = c.parent_id AND p.article_id = c.article_id
    AND p.status = 'approved' AND p.hidden = 0
  WHERE c.status = 'approved' AND c.hidden = 0;
