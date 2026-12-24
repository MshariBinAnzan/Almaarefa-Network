import { z } from 'zod';

/**
 * Checks whether a URL is a safe HTTP(S) URL or an allowed local upload path.
 * Rejects javascript:, data:, vbscript:, file:, and protocol-relative (//) URLs.
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;

  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/api/v1/uploads/private/') ||
    trimmed.startsWith('/api/v1/clubs/')
  ) {
    return !trimmed.startsWith('//') && !/[\r\n]/.test(trimmed);
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Zod schema validating that a URL is a safe HTTP(S) URL (or allowed relative upload path).
 */
export function safeHttpUrlSchema(
  message = 'URL must be a valid HTTP or HTTPS URL',
  maxLen = 1000
) {
  return z
    .string()
    .trim()
    .max(maxLen)
    .refine(isSafeHttpUrl, { message });
}
