-- =============================================================================
-- Migration 019: Admin Approval Workflow for Student-Created Events
-- =============================================================================
-- 1. Add status, reviewed_by, review_note, and reviewed_at columns to
--    public.campus_events. All existing rows default to 'APPROVED' so every
--    existing event remains visible for full backward compatibility.
-- 2. Add covering indexes for status/start_time filtering and creator lookups.
-- 3. Update Row-Level Security (RLS) policies on public.campus_events so
--    non-admins can only read APPROVED events (plus their own submissions)
--    and can only insert PENDING events.
-- =============================================================================

ALTER TABLE public.campus_events
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'APPROVED';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_campus_events_status'
      AND conrelid = 'public.campus_events'::regclass
  ) THEN
    ALTER TABLE public.campus_events
      ADD CONSTRAINT chk_campus_events_status
      CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'));
  END IF;
END
$$;

ALTER TABLE public.campus_events
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.users(user_id) ON DELETE SET NULL;

ALTER TABLE public.campus_events
  ADD COLUMN IF NOT EXISTS review_note TEXT;

ALTER TABLE public.campus_events
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_campus_events_status_start
  ON public.campus_events(status, start_time ASC);

CREATE INDEX IF NOT EXISTS idx_campus_events_created_by_created_at
  ON public.campus_events(created_by, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_campus_events_reviewed_by
  ON public.campus_events(reviewed_by);

-- Update RLS policies on campus_events
DROP POLICY IF EXISTS campus_events_select ON public.campus_events;
CREATE POLICY campus_events_select ON public.campus_events
  FOR SELECT USING (
    auth.uid() IS NOT NULL
    AND (
      status = 'APPROVED'
      OR created_by = auth.uid()
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS campus_events_insert ON public.campus_events;
CREATE POLICY campus_events_insert ON public.campus_events
  FOR INSERT WITH CHECK (
    (public.is_admin() AND status IN ('APPROVED', 'PENDING'))
    OR (
      NOT public.is_admin()
      AND status = 'PENDING'
      AND (
        (club_id IS NOT NULL AND public.is_club_manager(club_id))
        OR (club_id IS NULL AND created_by = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS campus_events_update ON public.campus_events;
CREATE POLICY campus_events_update ON public.campus_events
  FOR UPDATE USING (
    public.is_admin()
    OR (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND created_by = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR (
      (
        (club_id IS NOT NULL AND public.is_club_manager(club_id))
        OR (club_id IS NULL AND created_by = auth.uid())
      )
    )
  );
