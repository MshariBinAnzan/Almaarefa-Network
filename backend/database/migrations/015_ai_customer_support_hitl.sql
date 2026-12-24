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
