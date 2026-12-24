-- =============================================================================
-- Migration 012: Auto-Quarantine Support on Comments & Chat Messages
-- =============================================================================

ALTER TABLE post_comments
  ADD COLUMN IF NOT EXISTS is_quarantined BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS quarantined_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_post_comments_visible
  ON post_comments(post_id, is_deleted, is_quarantined, created_at ASC);

ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS is_quarantined BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS quarantined_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_chat_messages_visible
  ON chat_messages(room_type, room_id, is_deleted, is_quarantined, created_at ASC);
