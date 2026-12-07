-- =============================================================================
-- Migration 005: Strict Supabase Row-Level Security (RLS) Policies
-- =============================================================================
-- Safe & idempotent for both:
--   1. Supabase PostgreSQL 16 (where schema `auth`, `auth.uid()`, and role
--      `authenticated` already exist).
--   2. Local PGlite / Docker PostgreSQL (where a minimal `auth.uid()` shim
--      reading `request.jwt.claim.sub` / `request.jwt.claims` is created only
--      if schema `auth` does not exist).
-- =============================================================================

-- 1. Guarded auth.uid() compatibility shim for non-Supabase PostgreSQL
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.schemata WHERE schema_name = 'auth'
  ) THEN
    CREATE SCHEMA auth;
    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS UUID
    LANGUAGE sql
    STABLE
    AS $fn$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
      )::uuid;
    $fn$;
  END IF;
END
$$;

-- 2. Ensure RLS is enabled on all 24 domain tables
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_group ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_creation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_moderation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_tickets ENABLE ROW LEVEL SECURITY;

-- 3. SECURITY DEFINER helper functions to avoid infinite RLS recursion
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE user_id = auth.uid()
      AND role = 'ADMIN'
      AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_faculty_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE user_id = auth.uid()
      AND role IN ('ADMIN', 'FACULTY')
      AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_club_manager(p_club_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.club_members
      WHERE club_id = p_club_id
        AND user_id = auth.uid()
        AND status = 'ACTIVE'
        AND UPPER(member_role) IN ('PRESIDENT', 'LEADER', 'OFFICER', 'ADMIN')
    );
$$;

-- 4. Explicit RLS Policies (SELECT, INSERT, UPDATE, DELETE)

-- departments: public read (needed by registration page), admin write
DROP POLICY IF EXISTS departments_select ON public.departments;
CREATE POLICY departments_select ON public.departments
  FOR SELECT USING (true);
DROP POLICY IF EXISTS departments_insert ON public.departments;
CREATE POLICY departments_insert ON public.departments
  FOR INSERT WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS departments_update ON public.departments;
CREATE POLICY departments_update ON public.departments
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS departments_delete ON public.departments;
CREATE POLICY departments_delete ON public.departments
  FOR DELETE USING (public.is_admin());

-- courses: authenticated read, faculty/admin write
DROP POLICY IF EXISTS courses_select ON public.courses;
CREATE POLICY courses_select ON public.courses
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS courses_insert ON public.courses;
CREATE POLICY courses_insert ON public.courses
  FOR INSERT WITH CHECK (public.is_faculty_or_admin());
DROP POLICY IF EXISTS courses_update ON public.courses;
CREATE POLICY courses_update ON public.courses
  FOR UPDATE USING (public.is_faculty_or_admin()) WITH CHECK (public.is_faculty_or_admin());
DROP POLICY IF EXISTS courses_delete ON public.courses;
CREATE POLICY courses_delete ON public.courses
  FOR DELETE USING (public.is_faculty_or_admin());

-- class_group: authenticated read, faculty/admin write
DROP POLICY IF EXISTS class_group_select ON public.class_group;
CREATE POLICY class_group_select ON public.class_group
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS class_group_insert ON public.class_group;
CREATE POLICY class_group_insert ON public.class_group
  FOR INSERT WITH CHECK (public.is_faculty_or_admin());
DROP POLICY IF EXISTS class_group_update ON public.class_group;
CREATE POLICY class_group_update ON public.class_group
  FOR UPDATE USING (public.is_faculty_or_admin()) WITH CHECK (public.is_faculty_or_admin());
DROP POLICY IF EXISTS class_group_delete ON public.class_group;
CREATE POLICY class_group_delete ON public.class_group
  FOR DELETE USING (public.is_faculty_or_admin());

-- users: authenticated read, self/admin insert & update, admin delete
DROP POLICY IF EXISTS users_select ON public.users;
CREATE POLICY users_select ON public.users
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS users_insert ON public.users;
CREATE POLICY users_insert ON public.users
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS users_delete ON public.users;
CREATE POLICY users_delete ON public.users
  FOR DELETE USING (public.is_admin());

-- profiles: authenticated read, self/admin insert & update, admin delete
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS profiles_delete ON public.profiles;
CREATE POLICY profiles_delete ON public.profiles
  FOR DELETE USING (public.is_admin());

-- student_verification_requests: owner or admin read, owner insert, admin update/delete
DROP POLICY IF EXISTS verification_requests_select ON public.student_verification_requests;
CREATE POLICY verification_requests_select ON public.student_verification_requests
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS verification_requests_insert ON public.student_verification_requests;
CREATE POLICY verification_requests_insert ON public.student_verification_requests
  FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS verification_requests_update ON public.student_verification_requests;
CREATE POLICY verification_requests_update ON public.student_verification_requests
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS verification_requests_delete ON public.student_verification_requests;
CREATE POLICY verification_requests_delete ON public.student_verification_requests
  FOR DELETE USING (public.is_admin());

-- class_group_members: authenticated read, self/admin join & leave, admin update
DROP POLICY IF EXISTS class_group_members_select ON public.class_group_members;
CREATE POLICY class_group_members_select ON public.class_group_members
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS class_group_members_insert ON public.class_group_members;
CREATE POLICY class_group_members_insert ON public.class_group_members
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS class_group_members_update ON public.class_group_members;
CREATE POLICY class_group_members_update ON public.class_group_members
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS class_group_members_delete ON public.class_group_members;
CREATE POLICY class_group_members_delete ON public.class_group_members
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- clubs: authenticated read, admin insert/delete, club manager update
DROP POLICY IF EXISTS clubs_select ON public.clubs;
CREATE POLICY clubs_select ON public.clubs
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS clubs_insert ON public.clubs;
CREATE POLICY clubs_insert ON public.clubs
  FOR INSERT WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS clubs_update ON public.clubs;
CREATE POLICY clubs_update ON public.clubs
  FOR UPDATE USING (public.is_club_manager(club_id)) WITH CHECK (public.is_club_manager(club_id));
DROP POLICY IF EXISTS clubs_delete ON public.clubs;
CREATE POLICY clubs_delete ON public.clubs
  FOR DELETE USING (public.is_admin());

-- club_creation_requests: requester or admin read, requester insert, admin update/delete
DROP POLICY IF EXISTS club_creation_requests_select ON public.club_creation_requests;
CREATE POLICY club_creation_requests_select ON public.club_creation_requests
  FOR SELECT USING (requested_by = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS club_creation_requests_insert ON public.club_creation_requests;
CREATE POLICY club_creation_requests_insert ON public.club_creation_requests
  FOR INSERT WITH CHECK (requested_by = auth.uid());
DROP POLICY IF EXISTS club_creation_requests_update ON public.club_creation_requests;
CREATE POLICY club_creation_requests_update ON public.club_creation_requests
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS club_creation_requests_delete ON public.club_creation_requests;
CREATE POLICY club_creation_requests_delete ON public.club_creation_requests
  FOR DELETE USING (public.is_admin());

-- club_members: authenticated read, club manager insert/update, self or manager delete
DROP POLICY IF EXISTS club_members_select ON public.club_members;
CREATE POLICY club_members_select ON public.club_members
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS club_members_insert ON public.club_members;
CREATE POLICY club_members_insert ON public.club_members
  FOR INSERT WITH CHECK (public.is_club_manager(club_id));
DROP POLICY IF EXISTS club_members_update ON public.club_members;
CREATE POLICY club_members_update ON public.club_members
  FOR UPDATE USING (public.is_club_manager(club_id)) WITH CHECK (public.is_club_manager(club_id));
DROP POLICY IF EXISTS club_members_delete ON public.club_members;
CREATE POLICY club_members_delete ON public.club_members
  FOR DELETE USING (user_id = auth.uid() OR public.is_club_manager(club_id));

-- club_join_requests: requester or club manager read, requester insert, manager update, self/manager delete
DROP POLICY IF EXISTS club_join_requests_select ON public.club_join_requests;
CREATE POLICY club_join_requests_select ON public.club_join_requests
  FOR SELECT USING (user_id = auth.uid() OR public.is_club_manager(club_id));
DROP POLICY IF EXISTS club_join_requests_insert ON public.club_join_requests;
CREATE POLICY club_join_requests_insert ON public.club_join_requests
  FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS club_join_requests_update ON public.club_join_requests;
CREATE POLICY club_join_requests_update ON public.club_join_requests
  FOR UPDATE USING (public.is_club_manager(club_id)) WITH CHECK (public.is_club_manager(club_id));
DROP POLICY IF EXISTS club_join_requests_delete ON public.club_join_requests;
CREATE POLICY club_join_requests_delete ON public.club_join_requests
  FOR DELETE USING (user_id = auth.uid() OR public.is_club_manager(club_id));

-- posts: authenticated read (non-deleted or author/admin), author insert, author/admin update & delete
DROP POLICY IF EXISTS posts_select ON public.posts;
CREATE POLICY posts_select ON public.posts
  FOR SELECT USING (auth.uid() IS NOT NULL AND (NOT is_deleted OR author_id = auth.uid() OR public.is_admin()));
DROP POLICY IF EXISTS posts_insert ON public.posts;
CREATE POLICY posts_insert ON public.posts
  FOR INSERT WITH CHECK (author_id = auth.uid());
DROP POLICY IF EXISTS posts_update ON public.posts;
CREATE POLICY posts_update ON public.posts
  FOR UPDATE USING (author_id = auth.uid() OR public.is_admin())
  WITH CHECK (author_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS posts_delete ON public.posts;
CREATE POLICY posts_delete ON public.posts
  FOR DELETE USING (author_id = auth.uid() OR public.is_admin());

-- post_comments: authenticated read (non-deleted or author/admin), author insert, author/admin update & delete
DROP POLICY IF EXISTS post_comments_select ON public.post_comments;
CREATE POLICY post_comments_select ON public.post_comments
  FOR SELECT USING (auth.uid() IS NOT NULL AND (NOT is_deleted OR author_id = auth.uid() OR public.is_admin()));
DROP POLICY IF EXISTS post_comments_insert ON public.post_comments;
CREATE POLICY post_comments_insert ON public.post_comments
  FOR INSERT WITH CHECK (author_id = auth.uid());
DROP POLICY IF EXISTS post_comments_update ON public.post_comments;
CREATE POLICY post_comments_update ON public.post_comments
  FOR UPDATE USING (author_id = auth.uid() OR public.is_admin())
  WITH CHECK (author_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS post_comments_delete ON public.post_comments;
CREATE POLICY post_comments_delete ON public.post_comments
  FOR DELETE USING (author_id = auth.uid() OR public.is_admin());

-- post_reactions: authenticated read, owner/admin write
DROP POLICY IF EXISTS post_reactions_select ON public.post_reactions;
CREATE POLICY post_reactions_select ON public.post_reactions
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS post_reactions_insert ON public.post_reactions;
CREATE POLICY post_reactions_insert ON public.post_reactions
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS post_reactions_update ON public.post_reactions;
CREATE POLICY post_reactions_update ON public.post_reactions
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS post_reactions_delete ON public.post_reactions;
CREATE POLICY post_reactions_delete ON public.post_reactions
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- campus_events: authenticated read, club manager write
DROP POLICY IF EXISTS campus_events_select ON public.campus_events;
CREATE POLICY campus_events_select ON public.campus_events
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS campus_events_insert ON public.campus_events;
CREATE POLICY campus_events_insert ON public.campus_events
  FOR INSERT WITH CHECK (public.is_club_manager(club_id));
DROP POLICY IF EXISTS campus_events_update ON public.campus_events;
CREATE POLICY campus_events_update ON public.campus_events
  FOR UPDATE USING (public.is_club_manager(club_id)) WITH CHECK (public.is_club_manager(club_id));
DROP POLICY IF EXISTS campus_events_delete ON public.campus_events;
CREATE POLICY campus_events_delete ON public.campus_events
  FOR DELETE USING (public.is_club_manager(club_id));

-- event_rsvps: authenticated read, owner/admin write
DROP POLICY IF EXISTS event_rsvps_select ON public.event_rsvps;
CREATE POLICY event_rsvps_select ON public.event_rsvps
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS event_rsvps_insert ON public.event_rsvps;
CREATE POLICY event_rsvps_insert ON public.event_rsvps
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS event_rsvps_update ON public.event_rsvps;
CREATE POLICY event_rsvps_update ON public.event_rsvps
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS event_rsvps_delete ON public.event_rsvps;
CREATE POLICY event_rsvps_delete ON public.event_rsvps
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- club_feedback: author or club manager read, author insert, author/admin update & delete
DROP POLICY IF EXISTS club_feedback_select ON public.club_feedback;
CREATE POLICY club_feedback_select ON public.club_feedback
  FOR SELECT USING (user_id = auth.uid() OR public.is_club_manager(club_id));
DROP POLICY IF EXISTS club_feedback_insert ON public.club_feedback;
CREATE POLICY club_feedback_insert ON public.club_feedback
  FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS club_feedback_update ON public.club_feedback;
CREATE POLICY club_feedback_update ON public.club_feedback
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS club_feedback_delete ON public.club_feedback;
CREATE POLICY club_feedback_delete ON public.club_feedback
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- post_reports: reporter or admin read, reporter insert, admin update/delete
DROP POLICY IF EXISTS post_reports_select ON public.post_reports;
CREATE POLICY post_reports_select ON public.post_reports
  FOR SELECT USING (reported_by = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS post_reports_insert ON public.post_reports;
CREATE POLICY post_reports_insert ON public.post_reports
  FOR INSERT WITH CHECK (reported_by = auth.uid());
DROP POLICY IF EXISTS post_reports_update ON public.post_reports;
CREATE POLICY post_reports_update ON public.post_reports
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS post_reports_delete ON public.post_reports;
CREATE POLICY post_reports_delete ON public.post_reports
  FOR DELETE USING (public.is_admin());

-- post_moderation_actions & admin_audit_logs: admin only
DROP POLICY IF EXISTS post_moderation_actions_all ON public.post_moderation_actions;
CREATE POLICY post_moderation_actions_all ON public.post_moderation_actions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS admin_audit_logs_all ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_all ON public.admin_audit_logs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- notifications, notification_preferences, upload_tickets, refresh_tokens: owner or admin
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS notifications_delete ON public.notifications;
CREATE POLICY notifications_delete ON public.notifications
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS notification_preferences_select ON public.notification_preferences;
CREATE POLICY notification_preferences_select ON public.notification_preferences
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS notification_preferences_insert ON public.notification_preferences;
CREATE POLICY notification_preferences_insert ON public.notification_preferences
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS notification_preferences_update ON public.notification_preferences;
CREATE POLICY notification_preferences_update ON public.notification_preferences
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS notification_preferences_delete ON public.notification_preferences;
CREATE POLICY notification_preferences_delete ON public.notification_preferences
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS upload_tickets_select ON public.upload_tickets;
CREATE POLICY upload_tickets_select ON public.upload_tickets
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS upload_tickets_insert ON public.upload_tickets;
CREATE POLICY upload_tickets_insert ON public.upload_tickets
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS upload_tickets_update ON public.upload_tickets;
CREATE POLICY upload_tickets_update ON public.upload_tickets
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS upload_tickets_delete ON public.upload_tickets;
CREATE POLICY upload_tickets_delete ON public.upload_tickets
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS refresh_tokens_select ON public.refresh_tokens;
CREATE POLICY refresh_tokens_select ON public.refresh_tokens
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS refresh_tokens_insert ON public.refresh_tokens;
CREATE POLICY refresh_tokens_insert ON public.refresh_tokens
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS refresh_tokens_update ON public.refresh_tokens;
CREATE POLICY refresh_tokens_update ON public.refresh_tokens
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS refresh_tokens_delete ON public.refresh_tokens;
CREATE POLICY refresh_tokens_delete ON public.refresh_tokens
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- 5. Guarded Supabase role grants (runs only when Supabase `authenticated`/`anon` roles exist)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT USAGE ON SCHEMA public TO authenticated, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT SELECT ON public.departments TO anon;
    GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.is_faculty_or_admin() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.is_club_manager(UUID) TO authenticated;
  END IF;
END
$$;
