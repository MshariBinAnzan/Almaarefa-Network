-- =============================================================================
-- ALMAAREFA NETWORK — CONSOLIDATED POSTGRESQL / SUPABASE SCHEMA
-- Auto-consolidated from backend/database/migrations/001..016
-- Target Database: PostgreSQL 16+ / Supabase
-- =============================================================================

-- >>> BEGIN MIGRATION: 001_base_schema.sql <<<
-- Migration 001: Base Schema (Matches root schema.sql)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS departments (
    department_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS courses (
    course_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id UUID NOT NULL REFERENCES departments(department_id) ON DELETE RESTRICT,
    course_code VARCHAR(50) NOT NULL UNIQUE,
    course_name VARCHAR(150) NOT NULL,
    credit_hours INTEGER NOT NULL DEFAULT 3,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    university_email VARCHAR(255) NOT NULL UNIQUE,
    role VARCHAR(50) NOT NULL DEFAULT 'STUDENT',
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profiles (
    user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    department_id UUID REFERENCES departments(department_id) ON DELETE SET NULL,
    student_id VARCHAR(50) UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    avatar_url VARCHAR(500),
    bio TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS student_verification_requests (
    request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    submitted_student_id VARCHAR(50) NOT NULL,
    proof_document_url VARCHAR(500) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    reviewer_note TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS class_group (
    group_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL UNIQUE REFERENCES courses(course_id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    title VARCHAR(150) NOT NULL,
    semester VARCHAR(50),
    academic_year INTEGER,
    description TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS class_group_members (
    membership_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES class_group(group_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    member_role VARCHAR(50) NOT NULL DEFAULT 'MEMBER',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_class_group_member UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS club_creation_requests (
    request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requested_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    proposed_name VARCHAR(150) NOT NULL,
    category VARCHAR(100),
    description TEXT,
    proposal_file_url VARCHAR(500),
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    review_note TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS clubs (
    club_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    creation_request_id UUID UNIQUE REFERENCES club_creation_requests(request_id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL UNIQUE,
    category VARCHAR(100),
    description TEXT,
    logo_url VARCHAR(500),
    status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS club_members (
    membership_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id UUID NOT NULL REFERENCES clubs(club_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    member_role VARCHAR(50) NOT NULL DEFAULT 'MEMBER',
    status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_club_member UNIQUE (club_id, user_id)
);

CREATE TABLE IF NOT EXISTS club_join_requests (
    request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id UUID NOT NULL REFERENCES clubs(club_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    review_note TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS posts (
    post_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    club_id UUID REFERENCES clubs(club_id) ON DELETE SET NULL,
    mongo_post_id VARCHAR(100),
    post_type VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
    visibility VARCHAR(50) NOT NULL DEFAULT 'PUBLIC',
    moderation_status VARCHAR(50) NOT NULL DEFAULT 'APPROVED',
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    deletion_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS post_reports (
    report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    reported_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    reason VARCHAR(150) NOT NULL,
    description TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    review_note TEXT,
    reported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS post_moderation_actions (
    action_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    admin_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    action_type VARCHAR(50) NOT NULL,
    reason TEXT,
    action_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    action_type VARCHAR(100) NOT NULL,
    target_type VARCHAR(100) NOT NULL,
    target_id UUID,
    action_details TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);
CREATE INDEX IF NOT EXISTS idx_profiles_student_id ON profiles(student_id);
CREATE INDEX IF NOT EXISTS idx_profiles_department_id ON profiles(department_id);
CREATE INDEX IF NOT EXISTS idx_verification_user ON student_verification_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_verification_status ON student_verification_requests(status);
CREATE INDEX IF NOT EXISTS idx_courses_department ON courses(department_id);
CREATE INDEX IF NOT EXISTS idx_class_group_course ON class_group(course_id);
CREATE INDEX IF NOT EXISTS idx_class_members_user ON class_group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_club_creation_status ON club_creation_requests(status);
CREATE INDEX IF NOT EXISTS idx_club_members_user ON club_members(user_id);
CREATE INDEX IF NOT EXISTS idx_club_join_requests_club ON club_join_requests(club_id);
CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id);
CREATE INDEX IF NOT EXISTS idx_posts_club ON posts(club_id);
CREATE INDEX IF NOT EXISTS idx_posts_moderation_status ON posts(moderation_status);
CREATE INDEX IF NOT EXISTS idx_posts_is_deleted ON posts(is_deleted);
CREATE INDEX IF NOT EXISTS idx_reports_post ON post_reports(post_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON post_reports(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_admin ON admin_audit_logs(admin_id);


-- >>> END MIGRATION: 001_base_schema.sql <<<


-- >>> BEGIN MIGRATION: 002_complete_platform_schema.sql <<<
-- =============================================================================
-- Migration 002: Complete Platform Schema Extensions
-- Adds Auth credentials, Refresh Tokens, Post content/attachments/classGroupId,
-- Comments, Reactions, Campus Events, Event RSVPs, Club Feedback,
-- Notifications, Notification Preferences, and Presigned Upload Tickets.
-- =============================================================================

-- 1. Extend users table with password_hash
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);

-- 2. Extend profiles table with academic_year
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS academic_year INTEGER DEFAULT 1;

-- 3. Refresh tokens table for JWT lifecycle management
CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);

-- 4. Extend posts table for unified PostgreSQL storage (class_group_id, content, attachments)
ALTER TABLE posts ADD COLUMN IF NOT EXISTS class_group_id UUID REFERENCES class_group(group_id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_posts_class_group ON posts(class_group_id);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);

-- 5. Post comments table
CREATE TABLE IF NOT EXISTS post_comments (
    comment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id);
CREATE INDEX IF NOT EXISTS idx_post_comments_author ON post_comments(author_id);

-- 6. Post reactions table
CREATE TABLE IF NOT EXISTS post_reactions (
    reaction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    reaction_type VARCHAR(50) NOT NULL DEFAULT 'LIKE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_post_reaction UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_post_reactions_post ON post_reactions(post_id);
CREATE INDEX IF NOT EXISTS idx_post_reactions_user ON post_reactions(user_id);

-- 7. Campus events table (Unified Campus Calendar)
CREATE TABLE IF NOT EXISTS campus_events (
    event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id UUID NOT NULL REFERENCES clubs(club_id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    location VARCHAR(255) NOT NULL,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_campus_events_club ON campus_events(club_id);
CREATE INDEX IF NOT EXISTS idx_campus_events_start_time ON campus_events(start_time);

-- 8. Event RSVPs table
CREATE TABLE IF NOT EXISTS event_rsvps (
    rsvp_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES campus_events(event_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'GOING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_event_rsvp UNIQUE (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_event_rsvps_event ON event_rsvps(event_id);
CREATE INDEX IF NOT EXISTS idx_event_rsvps_user ON event_rsvps(user_id);

-- 9. Club feedback table
CREATE TABLE IF NOT EXISTS club_feedback (
    feedback_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id UUID NOT NULL REFERENCES clubs(club_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_club_feedback_club ON club_feedback(club_id);

-- 10. Notifications & Notification Preferences tables
CREATE TABLE IF NOT EXISTS notifications (
    notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    type VARCHAR(100) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    reference_type VARCHAR(100),
    reference_id UUID,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    push_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    thread_replies BOOLEAN NOT NULL DEFAULT TRUE,
    club_events BOOLEAN NOT NULL DEFAULT TRUE,
    campus_announcements BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 11. Upload tickets table for Presigned URL flow
CREATE TABLE IF NOT EXISTS upload_tickets (
    upload_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,
    size_bytes INTEGER,
    public_url VARCHAR(500) NOT NULL,
    is_uploaded BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_upload_tickets_user ON upload_tickets(user_id);


-- >>> END MIGRATION: 002_complete_platform_schema.sql <<<


-- >>> BEGIN MIGRATION: 003_supabase_auth_and_rls.sql <<<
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

-- >>> END MIGRATION: 003_supabase_auth_and_rls.sql <<<


-- >>> BEGIN MIGRATION: 004_multi_semester_class_groups.sql <<<
-- =============================================================================
-- Migration 004: Multi-Semester Class Groups
-- Replaces single-group-per-course uniqueness with (course_id, semester, academic_year)
-- so courses can host separate class groups across semesters/years.
-- =============================================================================

ALTER TABLE class_group DROP CONSTRAINT IF EXISTS class_group_course_id_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_class_group_course_term'
      AND conrelid = 'class_group'::regclass
  ) THEN
    ALTER TABLE class_group
      ADD CONSTRAINT uq_class_group_course_term
      UNIQUE (course_id, semester, academic_year);
  END IF;
END
$$;

-- >>> END MIGRATION: 004_multi_semester_class_groups.sql <<<


-- >>> BEGIN MIGRATION: 005_rls_policies.sql <<<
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

-- >>> END MIGRATION: 005_rls_policies.sql <<<


-- >>> BEGIN MIGRATION: 006_bookmarks_chat_and_events.sql <<<
-- =============================================================================
-- Migration 006: Post Bookmarks, Course/Club Chat Messages, & Flexible Events
-- =============================================================================

-- 1. Post bookmarks (per-user saved posts, no duplicates)
CREATE TABLE IF NOT EXISTS post_bookmarks (
    bookmark_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_post_bookmark UNIQUE (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_post_bookmarks_user_created
    ON post_bookmarks(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_bookmarks_post
    ON post_bookmarks(post_id);

-- 2. Course & Club real-time chat messages
CREATE TABLE IF NOT EXISTS chat_messages (
    message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type VARCHAR(20) NOT NULL CHECK (room_type IN ('COURSE', 'CLUB')),
    room_id UUID NOT NULL,
    sender_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_room
    ON chat_messages(room_type, room_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender
    ON chat_messages(sender_id);

-- 3. Make club_id optional on campus_events and allow optional class_group_id
ALTER TABLE campus_events ALTER COLUMN club_id DROP NOT NULL;
ALTER TABLE campus_events
    ADD COLUMN IF NOT EXISTS class_group_id UUID REFERENCES class_group(group_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_campus_events_class_group
    ON campus_events(class_group_id);

-- 4. Enable RLS on new tables
ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- 5. Helper function for chat room membership checks under RLS
CREATE OR REPLACE FUNCTION public.can_access_chat_room(p_room_type VARCHAR, p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN UPPER(p_room_type) = 'COURSE' THEN EXISTS (
      SELECT 1
      FROM public.class_group_members
      WHERE group_id = p_room_id
        AND user_id = auth.uid()
    )
    WHEN UPPER(p_room_type) = 'CLUB' THEN EXISTS (
      SELECT 1
      FROM public.club_members
      WHERE club_id = p_room_id
        AND user_id = auth.uid()
        AND status = 'ACTIVE'
    )
    ELSE FALSE
  END;
$$;

-- 6. RLS Policies for post_bookmarks (owner or admin)
DROP POLICY IF EXISTS post_bookmarks_select ON public.post_bookmarks;
CREATE POLICY post_bookmarks_select ON public.post_bookmarks
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS post_bookmarks_insert ON public.post_bookmarks;
CREATE POLICY post_bookmarks_insert ON public.post_bookmarks
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS post_bookmarks_delete ON public.post_bookmarks;
CREATE POLICY post_bookmarks_delete ON public.post_bookmarks
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- 7. RLS Policies for chat_messages (members only)
DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT USING (public.can_access_chat_room(room_type, room_id));

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid() AND public.can_access_chat_room(room_type, room_id)
  );

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages
  FOR DELETE USING (sender_id = auth.uid() OR public.is_admin());

-- 8. Update RLS Policies for campus_events to support optional club_id / class_group_id
DROP POLICY IF EXISTS campus_events_insert ON public.campus_events;
CREATE POLICY campus_events_insert ON public.campus_events
  FOR INSERT WITH CHECK (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND created_by = auth.uid())
  );

DROP POLICY IF EXISTS campus_events_update ON public.campus_events;
CREATE POLICY campus_events_update ON public.campus_events
  FOR UPDATE USING (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND (created_by = auth.uid() OR public.is_admin()))
  )
  WITH CHECK (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND (created_by = auth.uid() OR public.is_admin()))
  );

DROP POLICY IF EXISTS campus_events_delete ON public.campus_events;
CREATE POLICY campus_events_delete ON public.campus_events
  FOR DELETE USING (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND (created_by = auth.uid() OR public.is_admin()))
  );

-- 9. Guarded Supabase role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_bookmarks TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_messages TO authenticated;
    GRANT EXECUTE ON FUNCTION public.can_access_chat_room(VARCHAR, UUID) TO authenticated;
  END IF;
END
$$;

-- >>> END MIGRATION: 006_bookmarks_chat_and_events.sql <<<


-- >>> BEGIN MIGRATION: 007_social_otp_and_course_files.sql <<<
-- =============================================================================
-- Migration 007: Email OTP & Password Reset Tokens, Followers Graph, Course Files
-- =============================================================================

-- 1. Auth OTP & Password Reset Tokens (Local JWT / Dev fallback & Audit)
CREATE TABLE IF NOT EXISTS auth_otps (
    otp_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    purpose VARCHAR(30) NOT NULL CHECK (purpose IN ('EMAIL_VERIFY', 'PASSWORD_RESET')),
    code_hash VARCHAR(128) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_auth_otps_lookup
    ON auth_otps(LOWER(email), purpose, created_at DESC);

-- 2. User Followers Graph (Follow / Unfollow + Profile Counters)
CREATE TABLE IF NOT EXISTS user_followers (
    follower_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (follower_id, following_id),
    CONSTRAINT chk_user_followers_no_self CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_user_followers_following
    ON user_followers(following_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_followers_follower
    ON user_followers(follower_id, created_at DESC);

-- 3. Course Group Files Registry (Aggregated PDFs & Study Materials per Course Group)
CREATE TABLE IF NOT EXISTS course_group_files (
    file_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES class_group(group_id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    file_url VARCHAR(1000) NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    attachment_type VARCHAR(20) NOT NULL CHECK (attachment_type IN ('IMAGE', 'DOCUMENT')),
    size_bytes BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_course_group_files_group
    ON course_group_files(group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_course_group_files_post
    ON course_group_files(post_id);
CREATE INDEX IF NOT EXISTS idx_course_group_files_uploader
    ON course_group_files(uploaded_by);

-- 4. Backfill existing course group post attachments into course_group_files
INSERT INTO course_group_files (
    group_id,
    post_id,
    uploaded_by,
    file_name,
    file_url,
    mime_type,
    attachment_type,
    size_bytes,
    created_at
)
SELECT
    p.class_group_id,
    p.post_id,
    p.author_id,
    COALESCE(NULLIF(att->>'name', ''), 'attachment'),
    att->>'url',
    COALESCE(
        NULLIF(att->>'mimeType', ''),
        CASE
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.pdf' THEN 'application/pdf'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.docx' THEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.doc' THEN 'application/msword'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.pptx' THEN 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.ppt' THEN 'application/vnd.ms-powerpoint'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.png' THEN 'image/png'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.jpg' OR LOWER(COALESCE(att->>'name', '')) LIKE '%.jpeg' THEN 'image/jpeg'
            WHEN UPPER(COALESCE(att->>'type', '')) = 'IMAGE' THEN 'image/png'
            ELSE 'application/octet-stream'
        END
    ),
    CASE
        WHEN UPPER(COALESCE(att->>'type', '')) = 'IMAGE' THEN 'IMAGE'
        ELSE 'DOCUMENT'
    END,
    COALESCE((att->>'sizeBytes')::bigint, 0),
    p.created_at
FROM posts p
CROSS JOIN LATERAL jsonb_array_elements(
    CASE
        WHEN jsonb_typeof(p.attachments) = 'array' THEN p.attachments
        ELSE '[]'::jsonb
    END
) AS att
WHERE p.class_group_id IS NOT NULL
  AND p.is_deleted = FALSE
  AND COALESCE(att->>'url', '') <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM course_group_files f
      WHERE f.post_id = p.post_id
        AND f.file_url = (att->>'url')
  );

-- 5. Enable RLS on new tables
ALTER TABLE public.auth_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_group_files ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
DROP POLICY IF EXISTS auth_otps_admin_all ON public.auth_otps;
CREATE POLICY auth_otps_admin_all ON public.auth_otps
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS user_followers_select ON public.user_followers;
CREATE POLICY user_followers_select ON public.user_followers
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS user_followers_insert ON public.user_followers;
CREATE POLICY user_followers_insert ON public.user_followers
  FOR INSERT WITH CHECK (follower_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS user_followers_delete ON public.user_followers;
CREATE POLICY user_followers_delete ON public.user_followers
  FOR DELETE USING (follower_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS course_group_files_select ON public.course_group_files;
CREATE POLICY course_group_files_select ON public.course_group_files
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS course_group_files_insert ON public.course_group_files;
CREATE POLICY course_group_files_insert ON public.course_group_files
  FOR INSERT WITH CHECK (uploaded_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS course_group_files_delete ON public.course_group_files;
CREATE POLICY course_group_files_delete ON public.course_group_files
  FOR DELETE USING (uploaded_by = auth.uid() OR public.is_admin());

-- 7. Guarded Supabase role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, DELETE ON public.user_followers TO authenticated;
    GRANT SELECT, INSERT, DELETE ON public.course_group_files TO authenticated;
  END IF;
END
$$;

-- >>> END MIGRATION: 007_social_otp_and_course_files.sql <<<


-- >>> BEGIN MIGRATION: 008_club_files_and_clean_avatars.sql <<<
-- =============================================================================
-- Migration 008: Club Files Registry, Club Admin Post RLS, & Clean Avatars
-- =============================================================================

-- 1. Club Files Registry (Aggregated PDFs & Study/Club Materials per Club)
CREATE TABLE IF NOT EXISTS club_files (
    file_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id UUID NOT NULL REFERENCES clubs(club_id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    file_url VARCHAR(1000) NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    attachment_type VARCHAR(20) NOT NULL CHECK (attachment_type IN ('IMAGE', 'DOCUMENT')),
    size_bytes BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_club_files_club
    ON club_files(club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_club_files_post
    ON club_files(post_id);
CREATE INDEX IF NOT EXISTS idx_club_files_uploader
    ON club_files(uploaded_by);

-- 2. Backfill existing club post attachments into club_files
INSERT INTO club_files (
    club_id,
    post_id,
    uploaded_by,
    file_name,
    file_url,
    mime_type,
    attachment_type,
    size_bytes,
    created_at
)
SELECT
    p.club_id,
    p.post_id,
    p.author_id,
    COALESCE(NULLIF(att->>'name', ''), 'attachment'),
    att->>'url',
    COALESCE(
        NULLIF(att->>'mimeType', ''),
        CASE
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.pdf' THEN 'application/pdf'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.docx' THEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.doc' THEN 'application/msword'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.pptx' THEN 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.ppt' THEN 'application/vnd.ms-powerpoint'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.png' THEN 'image/png'
            WHEN LOWER(COALESCE(att->>'name', '')) LIKE '%.jpg' OR LOWER(COALESCE(att->>'name', '')) LIKE '%.jpeg' THEN 'image/jpeg'
            WHEN UPPER(COALESCE(att->>'type', '')) = 'IMAGE' THEN 'image/png'
            ELSE 'application/octet-stream'
        END
    ),
    CASE
        WHEN UPPER(COALESCE(att->>'type', '')) = 'IMAGE' THEN 'IMAGE'
        ELSE 'DOCUMENT'
    END,
    COALESCE((att->>'sizeBytes')::bigint, 0),
    p.created_at
FROM posts p
CROSS JOIN LATERAL jsonb_array_elements(
    CASE
        WHEN jsonb_typeof(p.attachments) = 'array' THEN p.attachments
        ELSE '[]'::jsonb
    END
) AS att
WHERE p.club_id IS NOT NULL
  AND p.is_deleted = FALSE
  AND COALESCE(att->>'url', '') <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM club_files f
      WHERE f.post_id = p.post_id
        AND f.file_url = (att->>'url')
  );

-- 3. Remove legacy placeholder stock avatar URLs so Major shortcut badges render cleanly
UPDATE profiles
SET avatar_url = NULL
WHERE avatar_url LIKE 'https://storage.almaarefa.edu/avatars/%';

-- 4. Enable RLS on club_files
ALTER TABLE public.club_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS club_files_select ON public.club_files;
CREATE POLICY club_files_select ON public.club_files
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS club_files_insert ON public.club_files;
CREATE POLICY club_files_insert ON public.club_files
  FOR INSERT WITH CHECK (
    uploaded_by = auth.uid() OR public.is_club_manager(club_id)
  );

DROP POLICY IF EXISTS club_files_delete ON public.club_files;
CREATE POLICY club_files_delete ON public.club_files
  FOR DELETE USING (
    uploaded_by = auth.uid() OR public.is_club_manager(club_id)
  );

-- 5. Allow club managers to update/delete club posts under RLS
DROP POLICY IF EXISTS posts_update ON public.posts;
CREATE POLICY posts_update ON public.posts
  FOR UPDATE USING (
    author_id = auth.uid()
    OR public.is_admin()
    OR (club_id IS NOT NULL AND public.is_club_manager(club_id))
  )
  WITH CHECK (
    author_id = auth.uid()
    OR public.is_admin()
    OR (club_id IS NOT NULL AND public.is_club_manager(club_id))
  );

DROP POLICY IF EXISTS posts_delete ON public.posts;
CREATE POLICY posts_delete ON public.posts
  FOR DELETE USING (
    author_id = auth.uid()
    OR public.is_admin()
    OR (club_id IS NOT NULL AND public.is_club_manager(club_id))
  );

-- 6. Guarded Supabase role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, DELETE ON public.club_files TO authenticated;
  END IF;
END
$$;

-- >>> END MIGRATION: 008_club_files_and_clean_avatars.sql <<<


-- >>> BEGIN MIGRATION: 009_club_chat_files_and_visibility.sql <<<
-- =============================================================================
-- Migration 009: Club Chat Attachments, Private Club File Visibility & RLS
-- =============================================================================

-- 1. Support attachments on chat_messages
ALTER TABLE chat_messages
    ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Track club context, visibility, and storage path on upload_tickets
ALTER TABLE upload_tickets
    ADD COLUMN IF NOT EXISTS club_id UUID REFERENCES clubs(club_id) ON DELETE CASCADE;
ALTER TABLE upload_tickets
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'PUBLIC'
        CHECK (visibility IN ('PUBLIC', 'CLUB_PRIVATE'));
ALTER TABLE upload_tickets
    ADD COLUMN IF NOT EXISTS storage_path VARCHAR(500);

CREATE INDEX IF NOT EXISTS idx_upload_tickets_club_visibility
    ON upload_tickets(club_id, visibility);

-- 3. Extend club_files to support both public post attachments and private club chat files
ALTER TABLE club_files
    ALTER COLUMN post_id DROP NOT NULL;

ALTER TABLE club_files
    ADD COLUMN IF NOT EXISTS chat_message_id UUID REFERENCES chat_messages(message_id) ON DELETE CASCADE;
ALTER TABLE club_files
    ADD COLUMN IF NOT EXISTS upload_id UUID REFERENCES upload_tickets(upload_id) ON DELETE SET NULL;
ALTER TABLE club_files
    ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'POST'
        CHECK (source IN ('POST', 'CHAT'));
ALTER TABLE club_files
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'PUBLIC'
        CHECK (visibility IN ('PUBLIC', 'CLUB_PRIVATE'));

CREATE INDEX IF NOT EXISTS idx_club_files_club_visibility
    ON club_files(club_id, visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_club_files_chat_message
    ON club_files(chat_message_id);
CREATE INDEX IF NOT EXISTS idx_club_files_upload
    ON club_files(upload_id);

-- 4. RLS Helper: active club members & platform admins
CREATE OR REPLACE FUNCTION public.is_club_member(p_club_id UUID)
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
    );
$$;

-- Update chat room helper so platform admins & active club members pass CLUB access
CREATE OR REPLACE FUNCTION public.can_access_chat_room(p_room_type VARCHAR, p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN UPPER(p_room_type) = 'COURSE' THEN EXISTS (
      SELECT 1
      FROM public.class_group_members
      WHERE group_id = p_room_id
        AND user_id = auth.uid()
    )
    WHEN UPPER(p_room_type) = 'CLUB' THEN public.is_club_member(p_room_id)
    ELSE FALSE
  END;
$$;

-- 5. Updated RLS Policies for club_files & upload_tickets
DROP POLICY IF EXISTS club_files_select ON public.club_files;
CREATE POLICY club_files_select ON public.club_files
  FOR SELECT USING (
    auth.uid() IS NOT NULL
    AND (
      visibility = 'PUBLIC'
      OR public.is_club_member(club_id)
    )
  );

DROP POLICY IF EXISTS club_files_insert ON public.club_files;
CREATE POLICY club_files_insert ON public.club_files
  FOR INSERT WITH CHECK (
    (source = 'POST' AND visibility = 'PUBLIC' AND (uploaded_by = auth.uid() OR public.is_club_manager(club_id)))
    OR (source = 'CHAT' AND visibility = 'CLUB_PRIVATE' AND uploaded_by = auth.uid() AND public.is_club_member(club_id))
  );

DROP POLICY IF EXISTS upload_tickets_select ON public.upload_tickets;
CREATE POLICY upload_tickets_select ON public.upload_tickets
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR (visibility = 'CLUB_PRIVATE' AND club_id IS NOT NULL AND public.is_club_member(club_id))
  );

-- 6. Guarded Supabase Storage RLS policy for private club chat objects
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS club_chat_storage_select ON storage.objects';
    EXECUTE $policy$
      CREATE POLICY club_chat_storage_select ON storage.objects
        FOR SELECT
        USING (
          name LIKE 'club_chat/%'
          AND split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          AND public.is_club_member((split_part(name, '/', 2))::uuid)
        )
    $policy$;
  END IF;
END
$$;

-- 7. Guarded Supabase role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.is_club_member(UUID) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.can_access_chat_room(VARCHAR, UUID) TO authenticated;
  END IF;
END
$$;

-- >>> END MIGRATION: 009_club_chat_files_and_visibility.sql <<<


-- >>> BEGIN MIGRATION: 010_major_cooldown_and_nested_comments.sql <<<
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

-- >>> END MIGRATION: 010_major_cooldown_and_nested_comments.sql <<<


-- >>> BEGIN MIGRATION: 011_majors_and_moderation_overhaul.sql <<<
-- =============================================================================
-- Migration 011: 14 Academic Majors, Comment Reporting, Chat Anti-Spam,
--                Read-Only Posting Restrictions, Sanctions & Support Appeals
-- =============================================================================

-- 1. Upsert all 14 exact academic majors (preserving SEED_IDS on fresh DBs)
INSERT INTO departments (department_id, name, code, description)
VALUES
  ('6c9d75a0-7f44-4a20-9fa7-de87698f27ac', 'Medicine & Surgery (MBBS)', 'MED', 'College of Medicine at Almaarefa University'),
  ('7d0e86b1-8a55-4b31-8ab8-ef98709a38bd', 'Doctor of Pharmacy (Pharm.D)', 'PHARM', 'College of Pharmacy at Almaarefa University'),
  (gen_random_uuid(), 'Nursing', 'NURS', 'Department of Nursing at Almaarefa University'),
  (gen_random_uuid(), 'Anaesthesia Technology', 'ANES', 'Department of Anaesthesia Technology at Almaarefa University'),
  (gen_random_uuid(), 'Emergency Medical Services', 'EMS', 'Department of Emergency Medical Services at Almaarefa University'),
  (gen_random_uuid(), 'Respiratory Care', 'RC', 'Department of Respiratory Care at Almaarefa University'),
  (gen_random_uuid(), 'Health Information Systems', 'HIS', 'Department of Health Information Systems at Almaarefa University'),
  ('4a7b53e8-5d22-4e08-9df5-bc65476d05ea', 'Computer Science', 'CS', 'Department of Computer Science and Artificial Intelligence at Almaarefa University'),
  ('5b8c64f9-6e33-4f19-8ef6-cd76587e16fb', 'Information Systems', 'IS', 'Department of Information Systems and Data Analytics at Almaarefa University'),
  (gen_random_uuid(), 'Industrial Engineering', 'IE', 'Department of Industrial Engineering at Almaarefa University'),
  (gen_random_uuid(), 'Accounting', 'ACC', 'Department of Accounting at Almaarefa University'),
  (gen_random_uuid(), 'Finance', 'FIN', 'Department of Finance at Almaarefa University'),
  (gen_random_uuid(), 'Business Analytics & AI', 'BAAI', 'Department of Business Analytics and Artificial Intelligence at Almaarefa University'),
  (gen_random_uuid(), 'Operations & Supply Chain Management', 'OSCM', 'Department of Operations and Supply Chain Management at Almaarefa University')
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description;

-- 2. Extend post_reports to support Comment Reporting & Abuse Prevention
ALTER TABLE post_reports
  ADD COLUMN IF NOT EXISTS comment_id UUID REFERENCES post_comments(comment_id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS target_type VARCHAR(20) NOT NULL DEFAULT 'POST';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_post_reports_target_type'
  ) THEN
    ALTER TABLE post_reports
      ADD CONSTRAINT chk_post_reports_target_type CHECK (target_type IN ('POST', 'COMMENT'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_post_reports_comment
  ON post_reports(comment_id);
CREATE INDEX IF NOT EXISTS idx_post_reports_status_reported_at
  ON post_reports(status, reported_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_post_reports_pending_post
  ON post_reports(post_id, reported_by)
  WHERE status = 'PENDING' AND target_type = 'POST';

CREATE UNIQUE INDEX IF NOT EXISTS uq_post_reports_pending_comment
  ON post_reports(comment_id, reported_by)
  WHERE status = 'PENDING' AND target_type = 'COMMENT' AND comment_id IS NOT NULL;

-- 3. Extend chat_messages with soft-delete support & create chat_reports
ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_room_active
  ON chat_messages(room_type, room_id, is_deleted, created_at ASC);

CREATE TABLE IF NOT EXISTS chat_reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES chat_messages(message_id) ON DELETE CASCADE,
  room_type VARCHAR(20) NOT NULL CHECK (room_type IN ('COURSE', 'CLUB')),
  room_id UUID NOT NULL,
  reported_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  offender_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  reason VARCHAR(150) NOT NULL,
  description TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RESOLVED', 'DISMISSED')),
  resolution_action VARCHAR(50),
  reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  review_note TEXT,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_reports_pending
  ON chat_reports(message_id, reported_by)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_chat_reports_status_reported_at
  ON chat_reports(status, reported_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_reports_message
  ON chat_reports(message_id);

-- 4. User Sanctions, Temporary Timeouts (Mutes), Read-Only Posting Restrictions & Support Appeals
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS muted_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mute_reason TEXT,
  ADD COLUMN IF NOT EXISTS is_posting_restricted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS restriction_reason TEXT,
  ADD COLUMN IF NOT EXISTS restricted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS restricted_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS warnings_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS user_sanctions (
  sanction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  issued_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  sanction_type VARCHAR(50) NOT NULL CHECK (
    sanction_type IN (
      'WARNING',
      'MUTE',
      'RESTRICT_POSTING',
      'LIFT_MUTE',
      'RESTORE_POSTING',
      'SUSPEND',
      'REACTIVATE'
    )
  ),
  scope VARCHAR(30) NOT NULL DEFAULT 'GLOBAL',
  reason TEXT NOT NULL,
  duration_minutes INTEGER,
  expires_at TIMESTAMPTZ,
  source_report_type VARCHAR(30),
  source_report_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_sanctions_user_created
  ON user_sanctions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS support_appeals (
  appeal_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_support_appeals_pending_user
  ON support_appeals(user_id)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_support_appeals_status_created
  ON support_appeals(status, created_at DESC);

-- 5. Enable RLS & Update Policies (allowing Admin inspection of chat context)
ALTER TABLE public.chat_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sanctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_appeals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT USING (
    public.can_access_chat_room(room_type, room_id) OR public.is_admin()
  );

DROP POLICY IF EXISTS chat_messages_update ON public.chat_messages;
CREATE POLICY chat_messages_update ON public.chat_messages
  FOR UPDATE USING (sender_id = auth.uid() OR public.is_admin())
  WITH CHECK (sender_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS chat_reports_select ON public.chat_reports;
CREATE POLICY chat_reports_select ON public.chat_reports
  FOR SELECT USING (reported_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS chat_reports_insert ON public.chat_reports;
CREATE POLICY chat_reports_insert ON public.chat_reports
  FOR INSERT WITH CHECK (
    reported_by = auth.uid() AND public.can_access_chat_room(room_type, room_id)
  );

DROP POLICY IF EXISTS chat_reports_update ON public.chat_reports;
CREATE POLICY chat_reports_update ON public.chat_reports
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS chat_reports_delete ON public.chat_reports;
CREATE POLICY chat_reports_delete ON public.chat_reports
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS user_sanctions_select ON public.user_sanctions;
CREATE POLICY user_sanctions_select ON public.user_sanctions
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS user_sanctions_insert ON public.user_sanctions;
CREATE POLICY user_sanctions_insert ON public.user_sanctions
  FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS user_sanctions_update ON public.user_sanctions;
CREATE POLICY user_sanctions_update ON public.user_sanctions
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS user_sanctions_delete ON public.user_sanctions;
CREATE POLICY user_sanctions_delete ON public.user_sanctions
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS support_appeals_select ON public.support_appeals;
CREATE POLICY support_appeals_select ON public.support_appeals
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS support_appeals_insert ON public.support_appeals;
CREATE POLICY support_appeals_insert ON public.support_appeals
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS support_appeals_update ON public.support_appeals;
CREATE POLICY support_appeals_update ON public.support_appeals
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS support_appeals_delete ON public.support_appeals;
CREATE POLICY support_appeals_delete ON public.support_appeals
  FOR DELETE USING (public.is_admin());

-- 6. Guarded Supabase role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_reports TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sanctions TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_appeals TO authenticated;
  END IF;
END
$$;

-- >>> END MIGRATION: 011_majors_and_moderation_overhaul.sql <<<


-- >>> BEGIN MIGRATION: 012_quarantine_and_moderation_enhancements.sql <<<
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

-- >>> END MIGRATION: 012_quarantine_and_moderation_enhancements.sql <<<


-- >>> BEGIN MIGRATION: 013_system_event_logs.sql <<<
-- ============================================================
-- Almaarefa Network - Migration 013
-- Lightweight System & Security Event Logs Table (single DB)
-- ============================================================

CREATE TABLE IF NOT EXISTS system_event_logs (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    level VARCHAR(20) NOT NULL CHECK (level IN ('INFO', 'WARN', 'ERROR')),
    category VARCHAR(40) NOT NULL CHECK (category IN ('AUTH', 'SECURITY', 'API_ERROR', 'RATE_LIMIT')),
    event_type VARCHAR(80) NOT NULL,
    status_code INTEGER,
    method VARCHAR(12),
    path VARCHAR(300),
    user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    masked_ip VARCHAR(64),
    message TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_system_event_logs_created_at
    ON system_event_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_event_logs_cat_level_created
    ON system_event_logs(category, level, created_at DESC);

ALTER TABLE public.system_event_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS system_event_logs_select ON public.system_event_logs;
CREATE POLICY system_event_logs_select ON public.system_event_logs
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS system_event_logs_insert ON public.system_event_logs;
CREATE POLICY system_event_logs_insert ON public.system_event_logs
    FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS system_event_logs_update ON public.system_event_logs;
CREATE POLICY system_event_logs_update ON public.system_event_logs
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS system_event_logs_delete ON public.system_event_logs;
CREATE POLICY system_event_logs_delete ON public.system_event_logs
    FOR DELETE USING (public.is_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.system_event_logs TO authenticated;
    END IF;
END
$$;

-- >>> END MIGRATION: 013_system_event_logs.sql <<<


-- >>> BEGIN MIGRATION: 014_admin_governance_watchlist_and_escalation.sql <<<
-- ============================================================
-- Almaarefa Network - Migration 014
-- Report Escalation, Internal Moderator Notes & Watchlist
-- ============================================================

-- 1. Extend post_reports and chat_reports with Student Affairs escalation & internal notes
ALTER TABLE post_reports
    ADD COLUMN IF NOT EXISTS is_escalated BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS escalated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS internal_notes TEXT;

ALTER TABLE chat_reports
    ADD COLUMN IF NOT EXISTS is_escalated BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS escalated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS internal_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_post_reports_escalated
    ON post_reports(is_escalated, reported_at DESC)
    WHERE is_escalated = TRUE;

CREATE INDEX IF NOT EXISTS idx_chat_reports_escalated
    ON chat_reports(is_escalated, reported_at DESC)
    WHERE is_escalated = TRUE;

-- 2. Moderation Keyword & Spam-Domain Watchlist
CREATE TABLE IF NOT EXISTS moderation_watchlist (
    rule_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pattern VARCHAR(200) NOT NULL,
    match_type VARCHAR(20) NOT NULL DEFAULT 'KEYWORD' CHECK (match_type IN ('KEYWORD', 'DOMAIN')),
    action_mode VARCHAR(20) NOT NULL DEFAULT 'FLAG' CHECK (action_mode IN ('FLAG', 'QUARANTINE')),
    reason_label VARCHAR(150) NOT NULL DEFAULT 'WATCHLIST_MATCH',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    hit_count INTEGER NOT NULL DEFAULT 0,
    created_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_moderation_watchlist_pattern
    ON moderation_watchlist(LOWER(pattern));

CREATE INDEX IF NOT EXISTS idx_moderation_watchlist_active
    ON moderation_watchlist(is_active, created_at DESC);

-- 3. Admin-only RLS policies for moderation_watchlist
ALTER TABLE public.moderation_watchlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS moderation_watchlist_select ON public.moderation_watchlist;
CREATE POLICY moderation_watchlist_select ON public.moderation_watchlist
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS moderation_watchlist_insert ON public.moderation_watchlist;
CREATE POLICY moderation_watchlist_insert ON public.moderation_watchlist
    FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS moderation_watchlist_update ON public.moderation_watchlist;
CREATE POLICY moderation_watchlist_update ON public.moderation_watchlist
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS moderation_watchlist_delete ON public.moderation_watchlist;
CREATE POLICY moderation_watchlist_delete ON public.moderation_watchlist
    FOR DELETE USING (public.is_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.moderation_watchlist TO authenticated;
    END IF;
END
$$;

-- >>> END MIGRATION: 014_admin_governance_watchlist_and_escalation.sql <<<


-- >>> BEGIN MIGRATION: 015_ai_customer_support_hitl.sql <<<
-- ============================================================
-- Almaarefa Network - Migration 015
-- AI Customer Support, RAG Knowledge Base & Human-in-the-Loop
-- ============================================================

-- 1. Support Sessions (Strict HITL State Machine)
CREATE TABLE IF NOT EXISTS support_sessions (
    session_id VARCHAR(120) PRIMARY KEY,
    user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    state VARCHAR(30) NOT NULL DEFAULT 'BOT_ACTIVE'
        CHECK (state IN ('BOT_ACTIVE', 'WAITING_FOR_HUMAN', 'HUMAN_ACTIVE')),
    visitor_name VARCHAR(120) NOT NULL DEFAULT 'Visitor',
    visitor_email VARCHAR(255),
    visitor_token_hash VARCHAR(128),
    origin VARCHAR(255),
    client_ip VARCHAR(64),
    assigned_agent_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_agent VARCHAR(120),
    escalation_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_message_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Support Conversation Messages
CREATE TABLE IF NOT EXISTS support_messages (
    message_id BIGSERIAL PRIMARY KEY,
    session_id VARCHAR(120) NOT NULL REFERENCES support_sessions(session_id) ON DELETE CASCADE,
    sender VARCHAR(20) NOT NULL
        CHECK (sender IN ('user', 'bot', 'agent', 'system')),
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Support Knowledge Base Documents
CREATE TABLE IF NOT EXISTS support_kb_documents (
    document_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(200) NOT NULL,
    source_type VARCHAR(30) NOT NULL DEFAULT 'markdown'
        CHECK (source_type IN ('text', 'markdown', 'file')),
    content_hash VARCHAR(64) NOT NULL,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    char_count INTEGER NOT NULL DEFAULT 0,
    created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. Support Knowledge Base Chunks & Vector Embeddings
CREATE TABLE IF NOT EXISTS support_kb_chunks (
    chunk_id BIGSERIAL PRIMARY KEY,
    document_id UUID NOT NULL REFERENCES support_kb_documents(document_id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding JSONB,
    embedding_dim INTEGER NOT NULL DEFAULT 0,
    embedding_model VARCHAR(100) NOT NULL DEFAULT 'lexical-bm25',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_support_sessions_state_last_msg
    ON support_sessions(state, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_sessions_user_id
    ON support_sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_support_messages_session_id
    ON support_messages(session_id, message_id ASC);

CREATE INDEX IF NOT EXISTS idx_support_kb_docs_hash
    ON support_kb_documents(content_hash);

CREATE INDEX IF NOT EXISTS idx_support_kb_chunks_doc
    ON support_kb_chunks(document_id, chunk_index ASC);

CREATE INDEX IF NOT EXISTS idx_support_kb_chunks_model_dim
    ON support_kb_chunks(embedding_model, embedding_dim);

-- 6. Row-Level Security (RLS) Policies
ALTER TABLE public.support_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_kb_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_kb_chunks ENABLE ROW LEVEL SECURITY;

-- support_sessions policies
DROP POLICY IF EXISTS support_sessions_select ON public.support_sessions;
CREATE POLICY support_sessions_select ON public.support_sessions
    FOR SELECT USING (
        public.is_admin()
        OR (user_id IS NOT NULL AND user_id = auth.uid())
    );

DROP POLICY IF EXISTS support_sessions_insert ON public.support_sessions;
CREATE POLICY support_sessions_insert ON public.support_sessions
    FOR INSERT WITH CHECK (
        public.is_admin()
        OR (user_id IS NOT NULL AND user_id = auth.uid())
    );

DROP POLICY IF EXISTS support_sessions_update ON public.support_sessions;
CREATE POLICY support_sessions_update ON public.support_sessions
    FOR UPDATE
    USING (
        public.is_admin()
        OR (user_id IS NOT NULL AND user_id = auth.uid())
    )
    WITH CHECK (
        public.is_admin()
        OR (user_id IS NOT NULL AND user_id = auth.uid())
    );

DROP POLICY IF EXISTS support_sessions_delete ON public.support_sessions;
CREATE POLICY support_sessions_delete ON public.support_sessions
    FOR DELETE USING (public.is_admin());

-- support_messages policies
DROP POLICY IF EXISTS support_messages_select ON public.support_messages;
CREATE POLICY support_messages_select ON public.support_messages
    FOR SELECT USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1
            FROM public.support_sessions s
            WHERE s.session_id = support_messages.session_id
              AND s.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS support_messages_insert ON public.support_messages;
CREATE POLICY support_messages_insert ON public.support_messages
    FOR INSERT WITH CHECK (
        public.is_admin()
        OR EXISTS (
            SELECT 1
            FROM public.support_sessions s
            WHERE s.session_id = support_messages.session_id
              AND s.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS support_messages_update ON public.support_messages;
CREATE POLICY support_messages_update ON public.support_messages
    FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS support_messages_delete ON public.support_messages;
CREATE POLICY support_messages_delete ON public.support_messages
    FOR DELETE USING (public.is_admin());

-- support_kb_documents policies (Admin-only)
DROP POLICY IF EXISTS support_kb_documents_select ON public.support_kb_documents;
CREATE POLICY support_kb_documents_select ON public.support_kb_documents
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS support_kb_documents_insert ON public.support_kb_documents;
CREATE POLICY support_kb_documents_insert ON public.support_kb_documents
    FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS support_kb_documents_update ON public.support_kb_documents;
CREATE POLICY support_kb_documents_update ON public.support_kb_documents
    FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS support_kb_documents_delete ON public.support_kb_documents;
CREATE POLICY support_kb_documents_delete ON public.support_kb_documents
    FOR DELETE USING (public.is_admin());

-- support_kb_chunks policies (Admin-only)
DROP POLICY IF EXISTS support_kb_chunks_select ON public.support_kb_chunks;
CREATE POLICY support_kb_chunks_select ON public.support_kb_chunks
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS support_kb_chunks_insert ON public.support_kb_chunks;
CREATE POLICY support_kb_chunks_insert ON public.support_kb_chunks
    FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS support_kb_chunks_update ON public.support_kb_chunks;
CREATE POLICY support_kb_chunks_update ON public.support_kb_chunks
    FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS support_kb_chunks_delete ON public.support_kb_chunks;
CREATE POLICY support_kb_chunks_delete ON public.support_kb_chunks
    FOR DELETE USING (public.is_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_sessions TO authenticated;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_messages TO authenticated;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_kb_documents TO authenticated;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_kb_chunks TO authenticated;
        GRANT USAGE, SELECT ON SEQUENCE public.support_messages_message_id_seq TO authenticated;
        GRANT USAGE, SELECT ON SEQUENCE public.support_kb_chunks_chunk_id_seq TO authenticated;
    END IF;
END
$$;

-- >>> END MIGRATION: 015_ai_customer_support_hitl.sql <<<


-- >>> BEGIN MIGRATION: 016_security_rls_hardening.sql <<<
-- =============================================================================
-- Migration 016: Security & RLS Hardening
-- =============================================================================
-- 1. Prevent authenticated users from escalating privileges or modifying
--    moderation/verification flags directly via PostgREST on public.users.
-- 2. Prevent post authors from tampering with moderation_status directly.
-- 3. Restrict direct SELECT/UPDATE of sensitive columns on public.users for
--    Supabase `authenticated` role (guarded so PGlite & vanilla PG work cleanly).
-- =============================================================================

-- 1. Restrict users UPDATE RLS policy to admins only
--    (Backend self-service flows execute via db.runAsSystem)
DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users
  FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 2. Guard posts.moderation_status against non-admin tampering under authenticated role
CREATE OR REPLACE FUNCTION public.guard_posts_moderation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NOT public.is_admin()
     AND NEW.moderation_status IS DISTINCT FROM OLD.moderation_status THEN
    RAISE EXCEPTION 'Only administrators can modify post moderation_status.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_posts_moderation_status ON public.posts;
CREATE TRIGGER trg_guard_posts_moderation_status
  BEFORE UPDATE ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_posts_moderation_status();

-- 3. Guarded column-level privilege hardening for Supabase `authenticated` role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE SELECT (password_hash) ON public.users FROM authenticated;
    REVOKE UPDATE ON public.users FROM authenticated;
    GRANT UPDATE (updated_at) ON public.users TO authenticated;
  END IF;
END
$$;

-- >>> END MIGRATION: 016_security_rls_hardening.sql <<<
