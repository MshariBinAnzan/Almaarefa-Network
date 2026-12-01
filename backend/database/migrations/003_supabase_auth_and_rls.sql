-- =============================================================================
-- Migration 003: Supabase Auth Link, Row-Level Security & Foreign Key Indexes
-- Enables RLS on all 24 domain tables, links public.users -> auth.users when
-- running on Supabase, and adds covering indexes for foreign keys.
-- =============================================================================

-- 1. Enable Row-Level Security on all 24 domain tables
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_group ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_creation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_moderation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_tickets ENABLE ROW LEVEL SECURITY;

-- 2. Link public.users(user_id) to Supabase auth.users(id) when auth.users exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'fk_users_auth_users'
        AND conrelid = 'public.users'::regclass
    ) THEN
      ALTER TABLE public.users
        ADD CONSTRAINT fk_users_auth_users
        FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
  END IF;
END
$$;

-- 3. Covering indexes for unindexed foreign keys
CREATE INDEX IF NOT EXISTS idx_verification_reviewed_by ON student_verification_requests(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_class_group_created_by ON class_group(created_by);
CREATE INDEX IF NOT EXISTS idx_club_creation_requested_by ON club_creation_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_club_creation_reviewed_by ON club_creation_requests(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_clubs_created_by ON clubs(created_by);
CREATE INDEX IF NOT EXISTS idx_club_join_requests_user ON club_join_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_club_join_requests_reviewed_by ON club_join_requests(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_posts_deleted_by ON posts(deleted_by);
CREATE INDEX IF NOT EXISTS idx_reports_reported_by ON post_reports(reported_by);
CREATE INDEX IF NOT EXISTS idx_reports_reviewed_by ON post_reports(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_mod_actions_post ON post_moderation_actions(post_id);
CREATE INDEX IF NOT EXISTS idx_mod_actions_admin ON post_moderation_actions(admin_id);
CREATE INDEX IF NOT EXISTS idx_campus_events_created_by ON campus_events(created_by);
CREATE INDEX IF NOT EXISTS idx_club_feedback_user ON club_feedback(user_id);
