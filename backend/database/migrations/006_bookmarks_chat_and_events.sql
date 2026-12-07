-- =============================================================================
-- Migration 006: Post Bookmarks, Course/Club Chat Messages, & Flexible Events
-- =============================================================================

-- 1. Post bookmarks (per-user saved posts, no duplicates)
CREATE TABLE IF NOT EXISTS post_bookmarks (
    bookmark_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_post_bookmark UNIQUE (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_post_bookmarks_user_created
    ON post_bookmarks(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_bookmarks_post
    ON post_bookmarks(post_id);

-- 2. Course & Club real-time chat messages
CREATE TABLE IF NOT EXISTS chat_messages (
    message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type VARCHAR(20) NOT NULL CHECK (room_type IN ('COURSE', 'CLUB')),
    room_id UUID NOT NULL,
    sender_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_room
    ON chat_messages(room_type, room_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender
    ON chat_messages(sender_id);

-- 3. Make club_id optional on campus_events and allow optional class_group_id
ALTER TABLE campus_events ALTER COLUMN club_id DROP NOT NULL;
ALTER TABLE campus_events
    ADD COLUMN IF NOT EXISTS class_group_id UUID REFERENCES class_group(group_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_campus_events_class_group
    ON campus_events(class_group_id);

-- 4. Enable RLS on new tables
ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- 5. Helper function for chat room membership checks under RLS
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
    WHEN UPPER(p_room_type) = 'CLUB' THEN EXISTS (
      SELECT 1
      FROM public.club_members
      WHERE club_id = p_room_id
        AND user_id = auth.uid()
        AND status = 'ACTIVE'
    )
    ELSE FALSE
  END;
$$;

-- 6. RLS Policies for post_bookmarks (owner or admin)
DROP POLICY IF EXISTS post_bookmarks_select ON public.post_bookmarks;
CREATE POLICY post_bookmarks_select ON public.post_bookmarks
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS post_bookmarks_insert ON public.post_bookmarks;
CREATE POLICY post_bookmarks_insert ON public.post_bookmarks
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS post_bookmarks_delete ON public.post_bookmarks;
CREATE POLICY post_bookmarks_delete ON public.post_bookmarks
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- 7. RLS Policies for chat_messages (members only)
DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT USING (public.can_access_chat_room(room_type, room_id));

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid() AND public.can_access_chat_room(room_type, room_id)
  );

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages
  FOR DELETE USING (sender_id = auth.uid() OR public.is_admin());

-- 8. Update RLS Policies for campus_events to support optional club_id / class_group_id
DROP POLICY IF EXISTS campus_events_insert ON public.campus_events;
CREATE POLICY campus_events_insert ON public.campus_events
  FOR INSERT WITH CHECK (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND created_by = auth.uid())
  );

DROP POLICY IF EXISTS campus_events_update ON public.campus_events;
CREATE POLICY campus_events_update ON public.campus_events
  FOR UPDATE USING (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND (created_by = auth.uid() OR public.is_admin()))
  )
  WITH CHECK (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND (created_by = auth.uid() OR public.is_admin()))
  );

DROP POLICY IF EXISTS campus_events_delete ON public.campus_events;
CREATE POLICY campus_events_delete ON public.campus_events
  FOR DELETE USING (
    (club_id IS NOT NULL AND public.is_club_manager(club_id))
    OR (club_id IS NULL AND (created_by = auth.uid() OR public.is_admin()))
  );

-- 9. Guarded Supabase role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_bookmarks TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_messages TO authenticated;
    GRANT EXECUTE ON FUNCTION public.can_access_chat_room(VARCHAR, UUID) TO authenticated;
  END IF;
END
$$;
