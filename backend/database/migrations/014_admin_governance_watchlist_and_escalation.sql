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
