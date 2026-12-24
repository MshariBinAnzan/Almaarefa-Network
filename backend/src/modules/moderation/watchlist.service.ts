import { db } from '../../config/db.js';
import { recordSystemEvent } from './system-logger.service.js';

export interface WatchlistCheckInput {
  content: string;
  targetType: 'POST' | 'COMMENT' | 'CHAT';
  authorId: string;
  authorRole: string;
  postId?: string;
  commentId?: string;
  messageId?: string;
  roomType?: 'COURSE' | 'CLUB';
  roomId?: string;
}

export interface WatchlistCheckResult {
  matched: boolean;
  ruleId?: string;
  pattern?: string;
  actionMode?: 'FLAG' | 'QUARANTINE';
  quarantined: boolean;
}

interface WatchlistRuleRow {
  rule_id: string;
  pattern: string;
  match_type: 'KEYWORD' | 'DOMAIN';
  action_mode: 'FLAG' | 'QUARANTINE';
  reason_label: string;
  created_by: string;
}

function normalizePattern(pattern: string, matchType: 'KEYWORD' | 'DOMAIN'): string {
  const lower = pattern.trim().toLowerCase();
  if (matchType === 'DOMAIN') {
    return lower
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .replace(/\/.*$/, '')
      .trim();
  }
  return lower;
}

/**
 * Evaluates newly published posts, comments, or chat messages against active
 * admin watchlist rules. Fail-safe: never breaks content creation on error.
 */
export async function evaluateWatchlistText(
  input: WatchlistCheckInput
): Promise<WatchlistCheckResult> {
  if (input.authorRole === 'ADMIN') {
    return { matched: false, quarantined: false };
  }

  const normalizedContent = String(input.content || '').toLowerCase();
  if (!normalizedContent.trim()) {
    return { matched: false, quarantined: false };
  }

  try {
    return await db.runAsSystem(async () => {
      const rulesRes = await db.query<WatchlistRuleRow>(
        `SELECT rule_id, pattern, match_type, action_mode, reason_label, created_by
         FROM moderation_watchlist
         WHERE is_active = TRUE
         ORDER BY CASE WHEN action_mode = 'QUARANTINE' THEN 0 ELSE 1 END, created_at ASC`
      );

      if (rulesRes.rowCount === 0) {
        return { matched: false, quarantined: false };
      }

      const matchedRule = rulesRes.rows.find((rule) => {
        const needle = normalizePattern(rule.pattern, rule.match_type);
        if (!needle) return false;
        return normalizedContent.includes(needle);
      });

      if (!matchedRule) {
        return { matched: false, quarantined: false };
      }

      const shouldQuarantine = matchedRule.action_mode === 'QUARANTINE';
      const reason = String(matchedRule.reason_label || 'WATCHLIST_MATCH').slice(0, 140);
      const description = `Auto-flagged by Watchlist (${matchedRule.match_type}): "${matchedRule.pattern}"`.slice(0, 500);

      await db.query(
        `UPDATE moderation_watchlist
         SET hit_count = hit_count + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE rule_id = $1`,
        [matchedRule.rule_id]
      );

      if (input.targetType === 'POST' && input.postId) {
        try {
          await db.query(
            `INSERT INTO post_reports (target_type, post_id, reported_by, reason, description, status)
             VALUES ('POST', $1, $2, $3, $4, 'PENDING')`,
            [input.postId, matchedRule.created_by, reason, description]
          );
        } catch (err: any) {
          if (err?.code !== '23505') throw err;
        }

        if (shouldQuarantine) {
          await db.query(
            `UPDATE posts
             SET moderation_status = 'PENDING'
             WHERE post_id = $1`,
            [input.postId]
          );
        }
      } else if (input.targetType === 'COMMENT' && input.postId && input.commentId) {
        try {
          await db.query(
            `INSERT INTO post_reports (target_type, post_id, comment_id, reported_by, reason, description, status)
             VALUES ('COMMENT', $1, $2, $3, $4, $5, 'PENDING')`,
            [input.postId, input.commentId, matchedRule.created_by, reason, description]
          );
        } catch (err: any) {
          if (err?.code !== '23505') throw err;
        }

        if (shouldQuarantine) {
          await db.query(
            `UPDATE post_comments
             SET is_quarantined = TRUE,
                 quarantined_at = COALESCE(quarantined_at, CURRENT_TIMESTAMP)
             WHERE comment_id = $1`,
            [input.commentId]
          );
        }
      } else if (
        input.targetType === 'CHAT' &&
        input.messageId &&
        input.roomType &&
        input.roomId
      ) {
        try {
          await db.query(
            `INSERT INTO chat_reports (message_id, room_type, room_id, reported_by, offender_id, reason, description, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')`,
            [
              input.messageId,
              input.roomType,
              input.roomId,
              matchedRule.created_by,
              input.authorId,
              reason,
              description,
            ]
          );
        } catch (err: any) {
          if (err?.code !== '23505') throw err;
        }

        if (shouldQuarantine) {
          await db.query(
            `UPDATE chat_messages
             SET is_quarantined = TRUE,
                 quarantined_at = COALESCE(quarantined_at, CURRENT_TIMESTAMP)
             WHERE message_id = $1`,
            [input.messageId]
          );
        }
      }

      void recordSystemEvent({
        level: 'WARN',
        category: 'SECURITY',
        eventType: 'WATCHLIST_TRIGGERED',
        statusCode: 201,
        userId: input.authorId,
        message: `Watchlist rule matched (${matchedRule.action_mode}): ${matchedRule.pattern}`,
        metadata: {
          targetType: input.targetType,
          ruleId: matchedRule.rule_id,
          actionMode: matchedRule.action_mode,
        },
      });

      return {
        matched: true,
        ruleId: matchedRule.rule_id,
        pattern: matchedRule.pattern,
        actionMode: matchedRule.action_mode,
        quarantined: shouldQuarantine,
      };
    });
  } catch {
    return { matched: false, quarantined: false };
  }
}
