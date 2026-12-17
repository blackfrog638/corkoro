ALTER TABLE comments ADD COLUMN parent_id INTEGER REFERENCES comments(id);
ALTER TABLE comments ADD COLUMN github_id INTEGER CHECK (github_id > 0);
ALTER TABLE comments ADD COLUMN avatar TEXT
  CHECK (avatar <> 'github' OR github_id IS NOT NULL);

-- An approved reply stays public independently of its parent. Never expose
-- a reference to a hidden comment, even across pages or after moderation.
DROP VIEW public_comments;
CREATE VIEW public_comments AS
  SELECT c.id, c.article_id AS articleId, c.display_name AS displayName,
         c.body, c.created_at AS createdAt, p.id AS parentId,
         c.github_id AS githubId, c.avatar
  FROM comments c
  LEFT JOIN comments p ON p.id = c.parent_id AND p.article_id = c.article_id
    AND p.status = 'approved' AND p.hidden = 0
  WHERE c.status = 'approved' AND c.hidden = 0;

CREATE TABLE comment_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  login TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX comment_session_expiry ON comment_sessions(expires_at);
