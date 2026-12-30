-- =============================================================================
-- Migration 018: Course Group Creation Requests & Duplicate Prevention
-- =============================================================================
-- 1. Create public.course_group_requests table allowing students to request
--    new official course groups from the master course list or custom entry.
-- 2. Enforce unique normalized_course_code among PENDING requests so duplicate
--    pending requests cannot be submitted concurrently.
-- 3. Add covering indexes for foreign keys and query filters.
-- 4. Enable strict Row-Level Security (RLS) matching migrations 005/011/015/017.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.course_group_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  course_code VARCHAR(50) NOT NULL,
  normalized_course_code VARCHAR(50) NOT NULL,
  course_name VARCHAR(150) NOT NULL,
  is_custom_course BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  review_note TEXT,
  created_group_id UUID REFERENCES public.class_group(group_id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_course_group_requests_pending_code
  ON public.course_group_requests(normalized_course_code)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_course_group_requests_status_submitted
  ON public.course_group_requests(status, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_group_requests_requested_by
  ON public.course_group_requests(requested_by, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_group_requests_reviewed_by
  ON public.course_group_requests(reviewed_by);

CREATE INDEX IF NOT EXISTS idx_course_group_requests_created_group
  ON public.course_group_requests(created_group_id);

-- Row-Level Security Policies
ALTER TABLE public.course_group_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_group_requests_select ON public.course_group_requests;
CREATE POLICY course_group_requests_select ON public.course_group_requests
  FOR SELECT USING (requested_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS course_group_requests_insert ON public.course_group_requests;
CREATE POLICY course_group_requests_insert ON public.course_group_requests
  FOR INSERT WITH CHECK (requested_by = auth.uid());

DROP POLICY IF EXISTS course_group_requests_update ON public.course_group_requests;
CREATE POLICY course_group_requests_update ON public.course_group_requests
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS course_group_requests_delete ON public.course_group_requests;
CREATE POLICY course_group_requests_delete ON public.course_group_requests
  FOR DELETE USING (public.is_admin());

-- Guarded grant for Supabase authenticated role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_group_requests TO authenticated;
  END IF;
END
$$;
