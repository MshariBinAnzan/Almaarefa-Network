import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../../config/db.js';
import { authenticate } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../utils/errors.js';
import { sendCreated } from '../../utils/response.js';
import {
  HIGH_PRIORITY_THRESHOLD,
  createReportSchema,
  supportAppealSchema,
} from './moderation.shared.js';

export const reportsRouter = Router();

// ============================================================================
// STUDENT REPORTING & SUPPORT APPEALS (/api/v1/reports)
// ============================================================================

// POST /api/v1/reports (Posts & Comments)
reportsRouter.post(
  '/',
  authenticate,
  validate({ body: createReportSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { postId, commentId, reason, description } = req.body;

      const postCheck = await db.query<{
        post_id: string;
        author_id: string;
      }>(
        'SELECT post_id, author_id FROM posts WHERE post_id = $1 AND is_deleted = FALSE',
        [postId]
      );
      if (postCheck.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      if (commentId) {
        const commentCheck = await db.query<{
          comment_id: string;
          author_id: string;
        }>(
          `SELECT comment_id, author_id
           FROM post_comments
           WHERE comment_id = $1 AND post_id = $2 AND is_deleted = FALSE`,
          [commentId, postId]
        );
        if (commentCheck.rowCount === 0) {
          throw new NotFoundError('Comment not found on this post.');
        }
        if (commentCheck.rows[0].author_id === userId) {
          throw new BadRequestError('You cannot report your own comment.');
        }

        const dupCommentReport = await db.query(
          `SELECT report_id FROM post_reports
           WHERE comment_id = $1 AND reported_by = $2 AND status = 'PENDING'`,
          [commentId, userId]
        );
        if (dupCommentReport.rowCount > 0) {
          throw new ConflictError(
            'You have already reported this comment and it is pending review.'
          );
        }

        const inserted = await db.query<{
          report_id: string;
          post_id: string;
          comment_id: string;
          target_type: 'COMMENT';
          reported_by: string;
          reason: string;
          description: string | null;
          status: string;
          reported_at: Date | string;
        }>(
          `INSERT INTO post_reports (post_id, comment_id, target_type, reported_by, reason, description, status)
           VALUES ($1, $2, 'COMMENT', $3, $4, $5, 'PENDING')
           RETURNING report_id, post_id, comment_id, target_type, reported_by, reason, description, status, reported_at`,
          [postId, commentId, userId, reason, description ?? null]
        );

        const r = inserted.rows[0];

        // Auto-quarantine comment at >= 3 unique pending reporters
        const cRepCountRes = await db.runAsSystem(() =>
          db.query<{ count: string }>(
            `SELECT COUNT(DISTINCT reported_by)::text AS count
             FROM post_reports
             WHERE comment_id = $1 AND target_type = 'COMMENT' AND status = 'PENDING'`,
            [commentId]
          )
        );
        let autoQuarantined = false;
        if (Number(cRepCountRes.rows[0]?.count ?? 0) >= HIGH_PRIORITY_THRESHOLD) {
          const qRes = await db.runAsSystem(() =>
            db.query(
              `UPDATE post_comments
               SET is_quarantined = TRUE,
                   quarantined_at = CURRENT_TIMESTAMP
               WHERE comment_id = $1 AND is_quarantined = FALSE AND is_deleted = FALSE`,
              [commentId]
            )
          );
          autoQuarantined = qRes.rowCount > 0;
        }

        return sendCreated(
          res,
          {
            reportId: r.report_id,
            targetType: 'COMMENT',
            postId: r.post_id,
            commentId: r.comment_id,
            reportedBy: r.reported_by,
            reason: r.reason,
            description: r.description,
            status: r.status,
            autoQuarantined,
            reportedAt: new Date(r.reported_at).toISOString(),
            createdAt: new Date(r.reported_at).toISOString(),
          },
          'Comment report submitted successfully for moderator review.'
        );
      }

      if (postCheck.rows[0].author_id === userId) {
        throw new BadRequestError('You cannot report your own post.');
      }

      const dupReport = await db.query(
        `SELECT report_id FROM post_reports
         WHERE post_id = $1 AND reported_by = $2 AND status = 'PENDING' AND target_type = 'POST'`,
        [postId, userId]
      );
      if (dupReport.rowCount > 0) {
        throw new ConflictError(
          'You have already reported this post and it is pending review.'
        );
      }

      const inserted = await db.query<{
        report_id: string;
        post_id: string;
        reported_by: string;
        reason: string;
        description: string | null;
        status: string;
        reported_at: Date | string;
      }>(
        `INSERT INTO post_reports (post_id, target_type, reported_by, reason, description, status)
         VALUES ($1, 'POST', $2, $3, $4, 'PENDING')
         RETURNING report_id, post_id, reported_by, reason, description, status, reported_at`,
        [postId, userId, reason, description ?? null]
      );

      const r = inserted.rows[0];

      // Auto-quarantine post at >= 3 unique pending reporters
      const pRepCountRes = await db.runAsSystem(() =>
        db.query<{ count: string }>(
          `SELECT COUNT(DISTINCT reported_by)::text AS count
           FROM post_reports
           WHERE post_id = $1 AND target_type = 'POST' AND status = 'PENDING'`,
          [postId]
        )
      );
      let autoQuarantined = false;
      if (Number(pRepCountRes.rows[0]?.count ?? 0) >= HIGH_PRIORITY_THRESHOLD) {
        const qRes = await db.runAsSystem(() =>
          db.query(
            `UPDATE posts
             SET moderation_status = 'PENDING',
                 updated_at = CURRENT_TIMESTAMP
             WHERE post_id = $1 AND moderation_status = 'APPROVED' AND is_deleted = FALSE`,
            [postId]
          )
        );
        autoQuarantined = qRes.rowCount > 0;
      }

      return sendCreated(
        res,
        {
          reportId: r.report_id,
          targetType: 'POST',
          postId: r.post_id,
          commentId: null,
          reportedBy: r.reported_by,
          reason: r.reason,
          description: r.description,
          status: r.status,
          autoQuarantined,
          reportedAt: new Date(r.reported_at).toISOString(),
          createdAt: new Date(r.reported_at).toISOString(),
        },
        'Report submitted successfully for moderator review.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/reports/support-appeal
reportsRouter.post(
  '/support-appeal',
  authenticate,
  validate({ body: supportAppealSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const isMuted =
        req.user!.mutedUntil &&
        new Date(req.user!.mutedUntil).getTime() > Date.now();

      if (!req.user!.isPostingRestricted && !isMuted) {
        throw new ConflictError(
          'Your account currently has full posting and messaging privileges.'
        );
      }

      const existingPending = await db.query(
        `SELECT appeal_id FROM support_appeals
         WHERE user_id = $1 AND status = 'PENDING'`,
        [userId]
      );
      if (existingPending.rowCount > 0) {
        throw new ConflictError(
          'You already have a pending privilege review request with campus support.'
        );
      }

      const inserted = await db.query<{
        appeal_id: string;
        status: string;
        created_at: Date | string;
      }>(
        `INSERT INTO support_appeals (user_id, message, status)
         VALUES ($1, $2, 'PENDING')
         RETURNING appeal_id, status, created_at`,
        [userId, req.body.message]
      );

      const a = inserted.rows[0];
      return sendCreated(
        res,
        {
          appealId: a.appeal_id,
          status: a.status,
          createdAt: new Date(a.created_at).toISOString(),
        },
        'Your request has been sent to campus support for review.'
      );
    } catch (err) {
      next(err);
    }
  }
);
