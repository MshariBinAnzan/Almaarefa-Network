import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';

/**
 * Determines whether authentication requests should use Supabase Auth or local JWTs.
 */
export function isSupabaseAuthEnabled(): boolean {
  if (env.nodeEnv === 'test' && env.authMode !== 'supabase') {
    return false;
  }
  if (env.authMode === 'local') {
    return false;
  }
  if (env.authMode === 'supabase') {
    return true;
  }
  return Boolean(env.supabaseUrl && env.supabasePublishableKey);
}

/**
 * Creates a stateless Supabase Auth client for per-request operations
 * (signUp, signInWithPassword, refreshSession, getUser) without session bleed.
 */
export function createSupabaseAuthClient(): SupabaseClient {
  if (!env.supabaseUrl || !env.supabasePublishableKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured when using Supabase Auth.'
    );
  }
  return createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Creates a user-scoped Supabase client carrying the user's Bearer JWT
 * so Supabase PostgREST/Storage calls execute strictly under the user's RLS policies.
 */
export function createSupabaseUserClient(accessToken: string): SupabaseClient {
  if (!env.supabaseUrl || !env.supabasePublishableKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured when using Supabase Auth.'
    );
  }
  return createClient(env.supabaseUrl, env.supabasePublishableKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

let adminClient: SupabaseClient | null = null;

/**
 * Returns a cached Supabase Admin client (using the secret / service_role key)
 * for server-side user provisioning, seeding, suspension, and deletion.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseSecretKey) {
    return null;
  }
  if (!adminClient) {
    adminClient = createClient(env.supabaseUrl, env.supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return adminClient;
}
