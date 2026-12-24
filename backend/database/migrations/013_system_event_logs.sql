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
