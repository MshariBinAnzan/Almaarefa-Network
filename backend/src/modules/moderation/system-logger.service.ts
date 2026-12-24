import { db } from '../../config/db.js';

export type SystemLogLevel = 'INFO' | 'WARN' | 'ERROR';
export type SystemLogCategory = 'AUTH' | 'SECURITY' | 'API_ERROR' | 'RATE_LIMIT';

export interface SystemEventInput {
  level: SystemLogLevel;
  category: SystemLogCategory;
  eventType: string;
  statusCode?: number | null;
  method?: string | null;
  path?: string | null;
  userId?: string | null;
  rawIp?: string | null;
  message: string;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEY_RE = /pass|token|secret|otp|auth|cookie|body|code/i;
const ALLOWED_CODE_KEYS = new Set(['errorCode', 'pgCode', 'statusCode']);
const ONE_HOUR_MS = 60 * 60 * 1000;

let lastAutoPruneAt = 0;
const inFlightLogs = new Set<Promise<void>>();

/**
 * Waits for any in-flight asynchronous system log inserts to complete.
 */
export async function flushSystemLogs(): Promise<void> {
  if (inFlightLogs.size === 0) return;
  await Promise.allSettled(Array.from(inFlightLogs));
}

/**
 * Masks an IP address so analytics/security logs preserve subnet insight
 * without storing full client IP addresses.
 */
export function maskIpAddress(rawIp?: string | null): string | null {
  if (!rawIp) return null;
  const firstHop = String(rawIp).split(',')[0].trim();
  if (!firstHop) return null;

  const cleaned = firstHop.replace(/^::ffff:/i, '');

  // IPv4: a.b.c.d -> a.b.x.x
  const ipv4Parts = cleaned.split('.');
  if (ipv4Parts.length === 4 && ipv4Parts.every((p) => /^\d{1,3}$/.test(p))) {
    return `${ipv4Parts[0]}.${ipv4Parts[1]}.x.x`;
  }

  // IPv6 (e.g., ::1 or 2001:db8:85a3::8a2e:370:7334)
  if (cleaned.includes(':')) {
    if (cleaned === '::1') return '::1 (local)';
    const parts = cleaned.split(':').filter(Boolean);
    const prefix = parts.slice(0, 3).join(':');
    return prefix ? `${prefix}::*` : 'ipv6::*';
  }

  return cleaned.slice(0, 32);
}

/**
 * Recursively redacts credential/secret keys and caps string lengths
 * so system_event_logs never persists sensitive payloads or oversized blobs.
 */
export function sanitizeMetadata(
  meta?: Record<string, unknown>,
  depth = 0
): Record<string, unknown> {
  if (!meta || typeof meta !== 'object' || depth > 3) {
    return {};
  }

  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_KEY_RE.test(key) && !ALLOWED_CODE_KEYS.has(key)) {
      clean[key] = '[REDACTED]';
      continue;
    }

    if (value === null || value === undefined) {
      clean[key] = null;
    } else if (typeof value === 'string') {
      clean[key] = value.slice(0, 250);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      clean[key] = value;
    } else if (Array.isArray(value)) {
      clean[key] = value.slice(0, 10).map((item) =>
        typeof item === 'string'
          ? item.slice(0, 120)
          : typeof item === 'number' || typeof item === 'boolean'
          ? item
          : '[Item]'
      );
    } else if (typeof value === 'object') {
      clean[key] = sanitizeMetadata(value as Record<string, unknown>, depth + 1);
    }
  }
  return clean;
}

function sanitizePath(rawPath?: string | null): string | null {
  if (!rawPath) return null;
  const withoutQuery = String(rawPath).split('?')[0].trim();
  return withoutQuery ? withoutQuery.slice(0, 280) : null;
}

/**
 * Deletes system_event_logs older than `days` (clamped 1..3650) and returns row count.
 */
export async function pruneSystemEventLogs(days = 90): Promise<number> {
  const safeDays = Math.min(3650, Math.max(1, Math.floor(Number(days) || 90)));
  const res = await db.runAsSystem(() =>
    db.query(
      `DELETE FROM system_event_logs
       WHERE created_at < CURRENT_TIMESTAMP - ($1::int * INTERVAL '1 day')`,
      [safeDays]
    )
  );
  return res.rowCount ?? 0;
}

/**
 * Persists a high-signal Auth, Security, Rate-Limit, or API Error event to Postgres.
 * Fail-safe: never throws into request handlers.
 */
export function recordSystemEvent(input: SystemEventInput): Promise<void> {
  const task = (async () => {
    try {
      const cleanPath = sanitizePath(input.path);
      const cleanMethod = input.method ? String(input.method).toUpperCase().slice(0, 12) : null;
      const cleanEvent = String(input.eventType || 'SYSTEM_EVENT').slice(0, 80);
      const cleanMessage = String(input.message || 'System event recorded').slice(0, 500);
      const maskedIp = maskIpAddress(input.rawIp);
      const cleanMeta = sanitizeMetadata(input.metadata);
      const validUuidUserId =
        input.userId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.userId)
          ? input.userId
          : null;

      await db.runAsSystem(async () => {
        await db.query(
          `INSERT INTO system_event_logs (
            level, category, event_type, status_code, method, path, user_id, masked_ip, message, metadata
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
          [
            input.level,
            input.category,
            cleanEvent,
            typeof input.statusCode === 'number' ? input.statusCode : null,
            cleanMethod,
            cleanPath,
            validUuidUserId,
            maskedIp,
            cleanMessage,
            JSON.stringify(cleanMeta),
          ]
        );

        const now = Date.now();
        if (now - lastAutoPruneAt >= ONE_HOUR_MS) {
          lastAutoPruneAt = now;
          await db.query(
            `DELETE FROM system_event_logs
             WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '90 days'`
          );
        }
      });
    } catch {
      // Non-blocking audit logging must never break primary request handling
    }
  })();

  inFlightLogs.add(task);
  task.finally(() => {
    inFlightLogs.delete(task);
  });
  return task;
}
