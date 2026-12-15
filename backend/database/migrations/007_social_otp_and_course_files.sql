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
