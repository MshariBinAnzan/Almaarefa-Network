-- =============================================================================
-- Migration 017: Club Feedback Rules (Active Members Only, One Per User, Public Read)
-- =============================================================================
-- 1. Deduplicate any existing duplicate (club_id, user_id) feedback rows,
--    retaining the most recent submission per user per club.
-- 2. Enforce UNIQUE (club_id, user_id) on public.club_feedback.
-- 3. Allow all authenticated users to view club feedback (SELECT RLS).
-- 4. Restrict club feedback submission (INSERT RLS) to ACTIVE club members.
-- =============================================================================

-- 1. Deduplicate any pre-existing multiple feedback entries per (club_id, user_id)
DELETE FROM public.club_feedback
WHERE feedback_id IN (
  SELECT feedback_id
  FROM (
    SELECT
      feedback_id,
      ROW_NUMBER() OVER (
        PARTITION BY club_id, user_id
        ORDER BY created_at DESC, feedback_id DESC
      ) AS rn
    FROM public.club_feedback
  ) ranked
  WHERE ranked.rn > 1
);

-- 2. Add idempotent UNIQUE constraint on (club_id, user_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_club_feedback_club_user'
      AND conrelid = 'public.club_feedback'::regclass
  ) THEN
    ALTER TABLE public.club_feedback
      ADD CONSTRAINT uq_club_feedback_club_user UNIQUE (club_id, user_id);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_club_feedback_user ON public.club_feedback(user_id);

-- 3. Allow all authenticated users (members and non-members) to view club feedback
DROP POLICY IF EXISTS club_feedback_select ON public.club_feedback;
CREATE POLICY club_feedback_select ON public.club_feedback
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- 4. Require active club membership to insert feedback for a club
DROP POLICY IF EXISTS club_feedback_insert ON public.club_feedback;
CREATE POLICY club_feedback_insert ON public.club_feedback
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.club_members cm
      WHERE cm.club_id = club_feedback.club_id
        AND cm.user_id = auth.uid()
        AND cm.status = 'ACTIVE'
    )
  );
