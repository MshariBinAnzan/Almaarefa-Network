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
