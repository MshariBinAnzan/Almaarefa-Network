-- =============================================================================
-- Migration 010: Monthly Major Change Cooldown & Nested Post Replies
-- 1. Track last major/department update timestamp on profiles (30-day cooldown)
-- 2. Add parent_comment_id to post_comments for threaded/nested replies
-- =============================================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS major_updated_at TIMESTAMPTZ;

ALTER TABLE post_comments
  ADD COLUMN IF NOT EXISTS parent_comment_id UUID REFERENCES post_comments(comment_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_post_comments_parent
  ON post_comments(parent_comment_id);
