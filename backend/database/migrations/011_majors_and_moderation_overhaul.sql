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
