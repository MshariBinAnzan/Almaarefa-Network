import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import {
  getSupabaseAdminClient,
  isSupabaseAuthEnabled,
} from '../../config/supabase.js';
import { validate } from '../../middlewares/validate.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { disconnectUserFromChats } from '../chat/chat.routes.js';
import { notificationsService } from '../notifications/notifications.service.js';
import {
  applyUserSanction,
  moderationActionSchema,
  escalateReportSchema,
} from './moderation.shared.js';

export const adminReportActionsRouter = Router();

// PATCH /api/v1/admin/reports/:reportId/escalate
adminReportActionsRouter.patch(
  '/reports/:reportId/escalate',
  validate({ body: escalateReportSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportId } = req.params;
      const { isEscalated, internalNotes } = req.body;
      const adminId = req.user!.userId;

      const repRes = await db.query<{
        report_id: string;
        target_type: 'POST' | 'COMMENT';
        post_id: string;
        comment_id: string | null;
      }>(
        `SELECT report_id, target_type, post_id, comment_id
         FROM post_reports
         WHERE report_id = $1`,
        [reportId]
      );
      if (repRes.rowCount === 0) {
        throw new NotFoundError('Report not found.');
      }

      const rep = repRes.rows[0];
      const escalatedAt = isEscalated ? new Date().toISOString() : null;
      const cleanNotes =
        internalNotes === undefined ? undefined : (internalNotes || null);

      await db.withTransaction(async (tx) => {
        const whereTarget =
          rep.target_type === 'COMMENT' && rep.comment_id
            ? `((comment_id = $4 AND target_type = 'COMMENT' AND status = 'PENDING') OR report_id = $5)`
            : `((post_id = $4 AND target_type = 'POST' AND status = 'PENDING') OR report_id = $5)`;

        if (cleanNotes !== undefined) {
          await tx.query(
            `UPDATE post_reports
             SET is_escalated = $1,
                 escalated_at = CASE WHEN $1 THEN COALESCE(escalated_at, $2::timestamptz) ELSE NULL END,
                 escalated_by = CASE WHEN $1 THEN $3::uuid ELSE NULL END,
                 internal_notes = $6
             WHERE ${whereTarget}`,
            [
              isEscalated,
              escalatedAt,
              adminId,
              rep.target_type === 'COMMENT' && rep.comment_id
                ? rep.comment_id
                : rep.post_id,
              reportId,
              cleanNotes,
            ]
          );
        } else {
          await tx.query(
            `UPDATE post_reports
             SET is_escalated = $1,
                 escalated_at = CASE WHEN $1 THEN COALESCE(escalated_at, $2::timestamptz) ELSE NULL END,
                 escalated_by = CASE WHEN $1 THEN $3::uuid ELSE NULL END
             WHERE ${whereTarget}`,
            [
              isEscalated,
              escalatedAt,
              adminId,
              rep.target_type === 'COMMENT' && rep.comment_id
                ? rep.comment_id
                : rep.post_id,
              reportId,
            ]
          );
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            adminId,
            isEscalated ? 'REPORT_ESCALATED' : 'REPORT_NOTE_UPDATED',
            rep.target_type,
            rep.comment_id ?? rep.post_id,
            JSON.stringify({
              reportId,
              isEscalated,
              hasInternalNotes: Boolean(cleanNotes),
            }),
          ]
        );
      });

      return sendSuccess(res, {
        reportId,
        isEscalated,
        escalatedAt,
        internalNotes: cleanNotes ?? null,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/reports/bulk-action
const bulkReportActionSchema = z.object({
  reportIds: z.array(z.string().uuid()).min(1).max(50),
  actionType: z.enum(['DISMISS', 'DELETE_CONTENT']),
  reason: z.string().trim().min(3).max(500),
});

adminReportActionsRouter.post(
  '/reports/bulk-action',
  validate({ body: bulkReportActionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportIds, actionType, reason } = req.body;
      const adminId = req.user!.userId;

      const foundRes = await db.query<{
        report_id: string;
        target_type: 'POST' | 'COMMENT';
        post_id: string;
        comment_id: string | null;
      }>(
        `SELECT report_id, target_type, post_id, comment_id
         FROM post_reports
         WHERE report_id = ANY($1::uuid[])`,
        [reportIds]
      );

      if (foundRes.rowCount === 0) {
        throw new NotFoundError('No matching content reports found.');
      }

      const uniqueTargets = new Map<
        string,
        { targetType: 'POST' | 'COMMENT'; postId: string; commentId: string | null }
      >();
      for (const row of foundRes.rows) {
        const key =
          row.target_type === 'COMMENT' && row.comment_id
            ? `COMMENT:${row.comment_id}`
            : `POST:${row.post_id}`;
        if (!uniqueTargets.has(key)) {
          uniqueTargets.set(key, {
            targetType: row.target_type,
            postId: row.post_id,
            commentId: row.comment_id,
          });
        }
      }

      await db.withTransaction(async (tx) => {
        const newStatus = actionType === 'DISMISS' ? 'DISMISSED' : 'RESOLVED';

        for (const t of uniqueTargets.values()) {
          if (actionType === 'DELETE_CONTENT') {
            if (t.targetType === 'COMMENT' && t.commentId) {
              await tx.query(
                `UPDATE post_comments
                 SET is_deleted = TRUE, is_quarantined = FALSE, updated_at = CURRENT_TIMESTAMP
                 WHERE comment_id = $1`,
                [t.commentId]
              );
            } else {
              await tx.query(
                `UPDATE posts
                 SET is_deleted = TRUE, deleted_by = $2, moderation_status = 'REJECTED', updated_at = CURRENT_TIMESTAMP
                 WHERE post_id = $1`,
                [t.postId, adminId]
              );
            }
          } else {
            if (t.targetType === 'COMMENT' && t.commentId) {
              await tx.query(
                `UPDATE post_comments
                 SET is_quarantined = FALSE, quarantined_at = NULL
                 WHERE comment_id = $1`,
                [t.commentId]
              );
            } else {
              await tx.query(
                `UPDATE posts
                 SET moderation_status = 'APPROVED'
                 WHERE post_id = $1 AND moderation_status = 'PENDING' AND is_deleted = FALSE`,
                [t.postId]
              );
            }
          }

          if (t.targetType === 'COMMENT' && t.commentId) {
            await tx.query(
              `UPDATE post_reports
               SET status = $1, reviewed_by = $2, review_note = $3, reviewed_at = CURRENT_TIMESTAMP
               WHERE comment_id = $4 AND target_type = 'COMMENT' AND status = 'PENDING'`,
              [newStatus, adminId, reason, t.commentId]
            );
          } else {
            await tx.query(
              `UPDATE post_reports
               SET status = $1, reviewed_by = $2, review_note = $3, reviewed_at = CURRENT_TIMESTAMP
               WHERE post_id = $4 AND target_type = 'POST' AND status = 'PENDING'`,
              [newStatus, adminId, reason, t.postId]
            );
          }
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'BULK_REPORTS', $3, $4)`,
          [
            adminId,
            `BULK_MODERATION_${actionType}`,
            foundRes.rows[0].post_id,
            JSON.stringify({
              processedTargets: uniqueTargets.size,
              reportCount: foundRes.rowCount,
              reason,
            }),
          ]
        );
      });

      return sendSuccess(res, {
        processedCount: uniqueTargets.size,
        actionType,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/moderation/action
adminReportActionsRouter.post(
  '/moderation/action',
  validate({ body: moderationActionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminId = req.user!.userId;
      const {
        reportId,
        postId,
        commentId,
        actionType,
        reason,
        suspendUser,
        dismissAllForTarget = true,
        sanction,
      } = req.body;

      const postCheck = await db.query<{
        post_id: string;
        author_id: string;
        is_deleted: boolean;
      }>('SELECT post_id, author_id, is_deleted FROM posts WHERE post_id = $1', [
        postId,
      ]);

      if (postCheck.rowCount === 0) {
        throw new NotFoundError('Target post not found.');
      }
      const post = postCheck.rows[0];

      let resolvedCommentId: string | null = commentId ?? null;
      let targetOffenderId = post.author_id;

      if (reportId) {
        const repCheck = await db.query<{
          report_id: string;
          post_id: string;
          comment_id: string | null;
          target_type: 'POST' | 'COMMENT';
        }>(
          'SELECT report_id, post_id, comment_id, target_type FROM post_reports WHERE report_id = $1',
          [reportId]
        );
        if (repCheck.rowCount === 0) {
          throw new NotFoundError('Referenced report not found.');
        }
        if (repCheck.rows[0].post_id !== postId) {
          throw new ValidationError(
            'Referenced report does not belong to the specified post.',
            [{ field: 'reportId', issue: 'Report does not match postId' }]
          );
        }
        if (!resolvedCommentId && repCheck.rows[0].comment_id) {
          resolvedCommentId = repCheck.rows[0].comment_id;
        }
      } else if (actionType === 'DELETE_POST') {
        const existingReports = await db.query<{ report_id: string }>(
          'SELECT report_id FROM post_reports WHERE post_id = $1 LIMIT 1',
          [postId]
        );
        if (existingReports.rowCount === 0) {
          throw new ForbiddenError(
            'Admins must submit a report with a reason before deleting a post.',
            'REPORT_REQUIRED'
          );
        }
      }

      if (resolvedCommentId) {
        const commentRes = await db.query<{
          comment_id: string;
          author_id: string;
        }>(
          'SELECT comment_id, author_id FROM post_comments WHERE comment_id = $1 AND post_id = $2',
          [resolvedCommentId, postId]
        );
        if (commentRes.rowCount === 0) {
          throw new NotFoundError('Referenced comment not found on this post.');
        }
        targetOffenderId = commentRes.rows[0].author_id;
      }

      if (sanction && targetOffenderId === adminId) {
        throw new ConflictError(
          'Administrators cannot sanction their own account.'
        );
      }

      const actuallySuspended = Boolean(
        suspendUser && targetOffenderId !== adminId
      );

      const result = await db.withTransaction(async (tx) => {
        if (actionType === 'DELETE_POST') {
          await tx.query(
            `UPDATE posts
             SET is_deleted = TRUE,
                 moderation_status = 'REJECTED',
                 deleted_at = CURRENT_TIMESTAMP,
                 deleted_by = $2,
                 deletion_reason = $3,
                 updated_at = CURRENT_TIMESTAMP
             WHERE post_id = $1`,
            [postId, adminId, reason]
          );

          await tx.query(
            `UPDATE post_reports
             SET status = 'RESOLVED',
                 reviewed_by = $2,
                 review_note = $3,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE post_id = $1 AND status = 'PENDING'`,
            [postId, adminId, reason]
          );

          await tx.query('DELETE FROM post_bookmarks WHERE post_id = $1', [
            postId,
          ]);
        } else if (actionType === 'DELETE_COMMENT') {
          if (!resolvedCommentId) {
            throw new ValidationError(
              'commentId is required when actionType is DELETE_COMMENT.',
              [{ field: 'commentId', issue: 'commentId is required' }]
            );
          }
          await tx.query(
            `UPDATE post_comments
             SET is_deleted = TRUE,
                 updated_at = CURRENT_TIMESTAMP
             WHERE comment_id = $1`,
            [resolvedCommentId]
          );

          await tx.query(
            `UPDATE post_reports
             SET status = 'RESOLVED',
                 reviewed_by = $2,
                 review_note = $3,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE comment_id = $1 AND status = 'PENDING'`,
            [resolvedCommentId, adminId, reason]
          );

          await notificationsService.createNotification(
            {
              userId: targetOffenderId,
              type: 'MODERATION_NOTICE',
              title: 'Comment Removed by Moderation',
              message: `Your comment was removed for violating community standards: ${reason}`,
              referenceType: 'POST',
              referenceId: postId,
            },
            tx
          );
        } else if (actionType === 'APPROVE_COMMENT') {
          if (!resolvedCommentId) {
            throw new ValidationError(
              'commentId is required when actionType is APPROVE_COMMENT.',
              [{ field: 'commentId', issue: 'commentId is required' }]
            );
          }
          await tx.query(
            `UPDATE post_comments
             SET is_quarantined = FALSE,
                 quarantined_at = NULL,
                 is_deleted = FALSE,
                 updated_at = CURRENT_TIMESTAMP
             WHERE comment_id = $1`,
            [resolvedCommentId]
          );

          await tx.query(
            `UPDATE post_reports
             SET status = 'DISMISSED',
                 reviewed_by = $2,
                 review_note = $3,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE comment_id = $1 AND status = 'PENDING'`,
            [resolvedCommentId, adminId, reason]
          );
        } else {
          if (actionType === 'APPROVE_POST') {
            await tx.query(
              `UPDATE posts
               SET moderation_status = 'APPROVED',
                   is_deleted = FALSE,
                   deleted_at = NULL,
                   deleted_by = NULL,
                   deletion_reason = NULL,
                   updated_at = CURRENT_TIMESTAMP
               WHERE post_id = $1`,
              [postId]
            );
          }

          const newReportStatus =
            actionType === 'DISMISS_REPORT' ? 'DISMISSED' : 'RESOLVED';
          if (resolvedCommentId && dismissAllForTarget) {
            await tx.query(
              `UPDATE post_reports
               SET status = $2,
                   reviewed_by = $3,
                   review_note = $4,
                   reviewed_at = CURRENT_TIMESTAMP
               WHERE comment_id = $1 AND status = 'PENDING'`,
              [resolvedCommentId, newReportStatus, adminId, reason]
            );
          } else if (dismissAllForTarget || !reportId) {
            await tx.query(
              `UPDATE post_reports
               SET status = $2,
                   reviewed_by = $3,
                   review_note = $4,
                   reviewed_at = CURRENT_TIMESTAMP
               WHERE post_id = $1 AND target_type = 'POST' AND status = 'PENDING'`,
              [postId, newReportStatus, adminId, reason]
            );
          } else {
            await tx.query(
              `UPDATE post_reports
               SET status = $2,
                   reviewed_by = $3,
                   review_note = $4,
                   reviewed_at = CURRENT_TIMESTAMP
               WHERE report_id = $1`,
              [reportId, newReportStatus, adminId, reason]
            );
          }
        }

        const modAction = await tx.query<{
          action_id: string;
          post_id: string;
          admin_id: string;
          action_type: string;
          reason: string | null;
          action_at: Date | string;
        }>(
          `INSERT INTO post_moderation_actions (post_id, admin_id, action_type, reason)
           VALUES ($1, $2, $3, $4)
           RETURNING action_id, post_id, admin_id, action_type, reason, action_at`,
          [postId, adminId, actionType, reason]
        );

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            adminId,
            `MODERATION_${actionType}`,
            resolvedCommentId ? 'COMMENT' : 'POST',
            resolvedCommentId ?? postId,
            JSON.stringify({
              reportId: reportId ?? null,
              postId,
              commentId: resolvedCommentId,
              reason,
              suspendUser: actuallySuspended,
              sanction: sanction ?? null,
            }),
          ]
        );

        let sanctionResult: { expiresAt: string | null } | null = null;
        if (sanction && targetOffenderId !== adminId) {
          sanctionResult = await applyUserSanction(tx, {
            targetUserId: targetOffenderId,
            adminId,
            sanctionType: sanction.type,
            reason: sanction.reason || reason,
            durationMinutes: sanction.durationMinutes,
            sourceReportType: resolvedCommentId
              ? 'COMMENT_REPORT'
              : 'POST_REPORT',
            sourceReportId: reportId ?? postId,
          });
        }

        if (actuallySuspended) {
          await tx.query(
            `UPDATE users
             SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [targetOffenderId]
          );
          await tx.query(
            `UPDATE refresh_tokens
             SET revoked_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [targetOffenderId]
          );
          await tx.query(
            `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
             VALUES ($1, 'SUSPEND_USER', 'USER', $2, $3)`,
            [
              adminId,
              targetOffenderId,
              JSON.stringify({ reason: `Suspended via moderation: ${reason}` }),
            ]
          );
        }

        if (actionType === 'DELETE_POST') {
          await notificationsService.createNotification(
            {
              userId: post.author_id,
              type: 'MODERATION_NOTICE',
              title: 'Post Removed by Moderation',
              message: `Your post was removed for violating community standards: ${reason}`,
              referenceType: 'POST',
              referenceId: postId,
            },
            tx
          );
        }

        return { row: modAction.rows[0], sanctionResult };
      });

      if (actuallySuspended) {
        disconnectUserFromChats(targetOffenderId);
      }

      if (
        suspendUser &&
        targetOffenderId !== adminId &&
        isSupabaseAuthEnabled()
      ) {
        const admin = getSupabaseAdminClient();
        if (admin) {
          try {
            await admin.auth.admin.updateUserById(targetOffenderId, {
              ban_duration: '876000h',
            });
          } catch {
            // Non-fatal: public.users.is_active = FALSE remains authoritative
          }
        }
      }

      return sendSuccess(
        res,
        {
          actionId: result.row.action_id,
          reportId: reportId ?? null,
          postId: result.row.post_id,
          commentId: resolvedCommentId,
          adminId: result.row.admin_id,
          actionType: result.row.action_type,
          reason: result.row.reason,
          userSuspended: actuallySuspended,
          sanctionApplied: sanction?.type ?? null,
          mutedUntil: result.sanctionResult?.expiresAt ?? null,
          actionAt: new Date(result.row.action_at).toISOString(),
        },
        200,
        'Moderation action executed successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);
