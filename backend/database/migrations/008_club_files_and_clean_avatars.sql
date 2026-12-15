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
