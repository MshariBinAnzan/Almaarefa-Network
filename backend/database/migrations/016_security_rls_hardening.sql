-- =============================================================================
-- Migration 016: Security & RLS Hardening
-- =============================================================================
-- 1. Prevent authenticated users from escalating privileges or modifying
--    moderation/verification flags directly via PostgREST on public.users.
-- 2. Prevent post authors from tampering with moderation_status directly.
-- 3. Restrict direct SELECT/UPDATE of sensitive columns on public.users for
--    Supabase `authenticated` role (guarded so PGlite & vanilla PG work cleanly).
-- =============================================================================

-- 1. Restrict users UPDATE RLS policy to admins only
--    (Backend self-service flows execute via db.runAsSystem)
DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users
  FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 2. Guard posts.moderation_status against non-admin tampering under authenticated role
CREATE OR REPLACE FUNCTION public.guard_posts_moderation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NOT public.is_admin()
     AND NEW.moderation_status IS DISTINCT FROM OLD.moderation_status THEN
    RAISE EXCEPTION 'Only administrators can modify post moderation_status.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_posts_moderation_status ON public.posts;
CREATE TRIGGER trg_guard_posts_moderation_status
  BEFORE UPDATE ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_posts_moderation_status();

-- 3. Guarded column-level privilege hardening for Supabase `authenticated` role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE SELECT (password_hash) ON public.users FROM authenticated;
    REVOKE UPDATE ON public.users FROM authenticated;
    GRANT UPDATE (updated_at) ON public.users TO authenticated;
  END IF;
END
$$;
