import dotenv from 'dotenv';
import path from 'path';

if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

export interface EnvConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  apiPrefix: string;
  publicBaseUrl: string;
  trustProxy: boolean | number | string;
  corsOrigins: string[];
  dbMode: 'auto' | 'pg' | 'pglite';
  dbEnforceRls: 'auto' | 'true' | 'false';
  databaseUrl: string;
  databaseSsl: boolean;
  databaseSslRejectUnauthorized: boolean;
  pgliteDataDir: string;
  autoMigrate: boolean;
  autoSeed: boolean;
  serveFrontend: boolean;
  authMode: 'auto' | 'supabase' | 'local';
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseSecretKey: string;
  supabaseJwtSecret: string;
  supabaseAutoConfirmEmail: boolean;
  supabaseStorageBucket: string;
  allowedEmailDomains: string[];
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: number;
  jwtRefreshExpiresInDays: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  authRateLimitMaxRequests: number;
  uploadStorageDir: string;
  uploadMaxSizeBytes: number;
  uploadPresignedExpiresSeconds: number;
  llmProvider: 'openai' | 'gemini';
  llmApiKey: string;
  openaiModel: string;
  openaiEmbeddingModel: string;
  geminiModel: string;
  geminiEmbeddingModel: string;
  ragChunkSize: number;
  ragChunkOverlap: number;
  ragTopK: number;
  ragMinSimilarity: number;
  supportRateLimitRequests: number;
  supportRateLimitWindowSeconds: number;
  escalationWebhookUrl: string;
}

const parseBoolean = (val: string | undefined, defaultVal: boolean): boolean => {
  if (val === undefined || val === '') return defaultVal;
  return val.toLowerCase() === 'true' || val === '1';
};

const parseNumber = (val: string | undefined, defaultVal: number): number => {
  if (val === undefined || val === '') return defaultVal;
  const parsed = Number(val);
  return Number.isNaN(parsed) ? defaultVal : parsed;
};

const parseFloatNumber = (val: string | undefined, defaultVal: number): number => {
  if (val === undefined || val === '') return defaultVal;
  const parsed = Number.parseFloat(val);
  return Number.isNaN(parsed) ? defaultVal : parsed;
};

function resolveLlmProvider(): 'openai' | 'gemini' {
  const explicit = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'gemini') return 'gemini';
  if (explicit === 'openai') return 'openai';
  if (!process.env.OPENAI_API_KEY && process.env.GEMINI_API_KEY) {
    return 'gemini';
  }
  return 'openai';
}

function resolveLlmApiKey(): string {
  const raw = (
    process.env.LLM_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();
  if (!raw || raw === 'your_api_key_here') return '';
  return raw;
}

const parseTrustProxy = (
  val: string | undefined
): boolean | number | string => {
  if (val === undefined || val === '') return false;
  const trimmed = val.trim().toLowerCase();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  const asNum = Number(trimmed);
  if (!Number.isNaN(asNum)) return asNum;
  return val.trim();
};

export const DEV_JWT_ACCESS_SECRET =
  'almaarefa_dev_access_secret_change_in_production_2026';
export const DEV_JWT_REFRESH_SECRET =
  'almaarefa_dev_refresh_secret_change_in_production_2026';

const port = parseNumber(process.env.PORT, 5000);
const databaseUrl = process.env.DATABASE_URL || '';
const defaultDatabaseSsl =
  databaseUrl.includes('supabase.co') ||
  databaseUrl.includes('supabase.com') ||
  databaseUrl.includes('sslmode=require');

export const env: EnvConfig = {
  nodeEnv: (process.env.NODE_ENV as EnvConfig['nodeEnv']) || 'development',
  port,
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || `http://localhost:${port}`,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  corsOrigins: (
    process.env.CORS_ORIGIN ||
    'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5000,http://127.0.0.1:5000,http://localhost:5173,http://localhost:5500,http://127.0.0.1:5500'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  dbMode: (process.env.DB_MODE as EnvConfig['dbMode']) || 'auto',
  dbEnforceRls:
    (process.env.DB_ENFORCE_RLS as EnvConfig['dbEnforceRls']) || 'auto',
  databaseUrl,
  databaseSsl: parseBoolean(process.env.DATABASE_SSL, defaultDatabaseSsl),
  databaseSslRejectUnauthorized: parseBoolean(
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED,
    process.env.NODE_ENV === 'production'
  ),
  pgliteDataDir:
    process.env.PGLITE_DATA_DIR ||
    path.resolve(process.cwd(), 'database', '.pgdata'),
  autoMigrate: parseBoolean(process.env.AUTO_MIGRATE, true),
  autoSeed: parseBoolean(
    process.env.AUTO_SEED,
    process.env.NODE_ENV !== 'production'
  ),
  serveFrontend: parseBoolean(
    process.env.SERVE_FRONTEND,
    process.env.NODE_ENV !== 'test'
  ),
  authMode: (process.env.AUTH_MODE as EnvConfig['authMode']) || 'auto',
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabasePublishableKey: (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim(),
  supabaseSecretKey: (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim(),
  supabaseJwtSecret: (process.env.SUPABASE_JWT_SECRET || '').trim(),
  supabaseAutoConfirmEmail: parseBoolean(
    process.env.SUPABASE_AUTO_CONFIRM_EMAIL,
    false
  ),
  supabaseStorageBucket: (process.env.SUPABASE_STORAGE_BUCKET || '').trim(),
  allowedEmailDomains: (process.env.ALLOWED_EMAIL_DOMAINS || 'student.um.edu.sa')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean),
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || DEV_JWT_ACCESS_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || DEV_JWT_REFRESH_SECRET,
  jwtAccessExpiresIn: parseNumber(process.env.JWT_ACCESS_EXPIRES_IN, 3600),
  jwtRefreshExpiresInDays: parseNumber(
    process.env.JWT_REFRESH_EXPIRES_IN_DAYS,
    7
  ),
  rateLimitWindowMs: parseNumber(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  rateLimitMaxRequests: parseNumber(process.env.RATE_LIMIT_MAX_REQUESTS, 300),
  authRateLimitMaxRequests: parseNumber(
    process.env.AUTH_RATE_LIMIT_MAX_REQUESTS,
    30
  ),
  uploadStorageDir:
    process.env.UPLOAD_STORAGE_DIR || path.resolve(process.cwd(), 'uploads'),
  uploadMaxSizeBytes: parseNumber(
    process.env.UPLOAD_MAX_SIZE_BYTES,
    25 * 1024 * 1024
  ),
  uploadPresignedExpiresSeconds: parseNumber(
    process.env.UPLOAD_PRESIGNED_EXPIRES_SECONDS,
    900
  ),
  llmProvider: resolveLlmProvider(),
  llmApiKey: resolveLlmApiKey(),
  openaiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
  openaiEmbeddingModel: (
    process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small'
  ).trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  geminiEmbeddingModel: (
    process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001'
  ).trim(),
  ragChunkSize: parseNumber(process.env.RAG_CHUNK_SIZE, 500),
  ragChunkOverlap: parseNumber(process.env.RAG_CHUNK_OVERLAP, 100),
  ragTopK: parseNumber(process.env.RAG_TOP_K, 4),
  ragMinSimilarity: parseFloatNumber(process.env.RAG_MIN_SIMILARITY, 0.35),
  supportRateLimitRequests: parseNumber(
    process.env.SUPPORT_RATE_LIMIT_REQUESTS,
    25
  ),
  supportRateLimitWindowSeconds: parseNumber(
    process.env.SUPPORT_RATE_LIMIT_WINDOW_SECONDS,
    60
  ),
  escalationWebhookUrl: (process.env.ESCALATION_WEBHOOK_URL || '').trim(),
};

if (env.nodeEnv === 'production') {
  if (
    env.jwtAccessSecret === DEV_JWT_ACCESS_SECRET ||
    env.jwtAccessSecret.length < 32
  ) {
    throw new Error(
      'JWT_ACCESS_SECRET must be set to a strong secret (>= 32 characters) in production.'
    );
  }
  if (
    env.authMode !== 'supabase' &&
    (env.jwtRefreshSecret === DEV_JWT_REFRESH_SECRET ||
      env.jwtRefreshSecret.length < 32)
  ) {
    throw new Error(
      'JWT_REFRESH_SECRET must be set to a strong secret (>= 32 characters) in production when not using Supabase Auth.'
    );
  }
}

