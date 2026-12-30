import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import {
  getSupabaseAdminClient,
  isSupabaseAuthEnabled,
} from '../../config/supabase.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import { disconnectUserFromChats } from '../chat/chat.routes.js';
import { notificationsService } from '../notifications/notifications.service.js';
import {
  applyUserSanction,
  reviewAppealSchema,
  reviewClubCreationSchema,
  reviewCourseGroupRequestSchema,
  updateUserStatusSchema,
  updateUserRoleSchema,
} from './moderation.shared.js';
import { resolveDepartmentCodeForCourseCode } from '../academic/course-catalog.js';

export const adminUsersRouter = Router();

// ============================================================================
// SUPPORT APPEALS & PRIVILEGE RESTORATION
// ============================================================================

// GET /api/v1/admin/appeals
adminUsersRouter.get(
  '/appeals',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const status = (req.query.status as string | undefined)
        ?.trim()
        .toUpperCase();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (status && status !== 'ALL') {
        params.push(status);
        conditions.push(`a.status = $${params.length}`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM support_appeals a ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        appeal_id: string;
        user_id: string;
        message: string;
        status: string;
        reviewed_by: string | null;
        review_note: string | null;
        created_at: Date | string;
        reviewed_at: Date | string | null;
        full_name: string;
        username: string;
        university_email: string;
        is_posting_restricted: boolean;
        restriction_reason: string | null;
        warnings_count: number;
      }>(
        `SELECT a.appeal_id, a.user_id, a.message, a.status, a.reviewed_by,
                a.review_note, a.created_at, a.reviewed_at,
                p.full_name, p.username, u.university_email,
                u.is_posting_restricted, u.restriction_reason, u.warnings_count
         FROM support_appeals a
         INNER JOIN users u ON u.user_id = a.user_id
         INNER JOIN profiles p ON p.user_id = a.user_id
         ${whereSql}
         ORDER BY CASE WHEN a.status = 'PENDING' THEN 0 ELSE 1 END ASC, a.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const items = listRes.rows.map((a) => ({
        appealId: a.appeal_id,
        userId: a.user_id,
        message: a.message,
        status: a.status,
        reviewedBy: a.reviewed_by,
        reviewNote: a.review_note,
        createdAt: new Date(a.created_at).toISOString(),
        reviewedAt: a.reviewed_at
          ? new Date(a.reviewed_at).toISOString()
          : null,
        user: {
          userId: a.user_id,
          fullName: a.full_name,
          username: a.username,
          universityEmail: a.university_email,
          isPostingRestricted: Boolean(a.is_posting_restricted),
          restrictionReason: a.restriction_reason,
          warningsCount: Number(a.warnings_count ?? 0),
        },
      }));

      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/appeals/:appealId
adminUsersRouter.patch(
  '/appeals/:appealId',
  validate({ body: reviewAppealSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { appealId } = req.params;
      const { status, reviewNote } = req.body;
      const adminId = req.user!.userId;

      const check = await db.query<{
        appeal_id: string;
        user_id: string;
        status: string;
      }>(
        'SELECT appeal_id, user_id, status FROM support_appeals WHERE appeal_id = $1',
        [appealId]
      );
      if (check.rowCount === 0) {
        throw new NotFoundError('Support appeal not found.');
      }
      if (check.rows[0].status !== 'PENDING') {
        throw new ConflictError('Support appeal has already been reviewed.');
      }

      const targetUserId = check.rows[0].user_id;

      await db.withTransaction(async (tx) => {
        await tx.query(
          `UPDATE support_appeals
           SET status = $2,
               reviewed_by = $3,
               review_note = $4,
               reviewed_at = CURRENT_TIMESTAMP
           WHERE appeal_id = $1`,
          [appealId, status, adminId, reviewNote ?? null]
        );

        if (status === 'APPROVED') {
          await tx.query(
            `UPDATE users
             SET is_posting_restricted = FALSE,
                 restriction_reason = NULL,
                 restricted_at = NULL,
                 restricted_by = NULL,
                 muted_until = NULL,
                 mute_reason = NULL,
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [targetUserId]
          );

          await tx.query(
            `INSERT INTO user_sanctions (
               user_id, issued_by, sanction_type, scope, reason,
               source_report_type, source_report_id, is_active
             ) VALUES ($1, $2, 'RESTORE_POSTING', 'GLOBAL', $3, 'APPEAL', $4, FALSE)`,
            [
              targetUserId,
              adminId,
              reviewNote || 'Posting privileges restored after support review',
              appealId,
            ]
          );

          await notificationsService.createNotification(
            {
              userId: targetUserId,
              type: 'MODERATION_NOTICE',
              title: 'Posting Privileges Restored',
              message:
                'Your posting and messaging privileges have been restored following support review. Please continue following Almaarefa community standards.',
              referenceType: 'APPEAL',
              referenceId: appealId,
            },
            tx
          );
        } else {
          await notificationsService.createNotification(
            {
              userId: targetUserId,
              type: 'MODERATION_NOTICE',
              title: 'Support Appeal Update',
              message: `Your privilege reinstatement request was declined.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
              referenceType: 'APPEAL',
              referenceId: appealId,
            },
            tx
          );
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'USER', $3, $4)`,
          [
            adminId,
            status === 'APPROVED'
              ? 'RESTORE_POSTING_PRIVILEGES'
              : 'DECLINE_APPEAL',
            targetUserId,
            JSON.stringify({ appealId, reviewNote: reviewNote ?? null }),
          ]
        );
      });

      return sendSuccess(
        res,
        { appealId, userId: targetUserId, status },
        200,
        status === 'APPROVED'
          ? 'Appeal approved and posting privileges restored.'
          : 'Appeal declined.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/users/:userId/restore-posting
adminUsersRouter.post(
  '/users/:userId/restore-posting',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const adminId = req.user!.userId;
      const reason =
        (typeof req.body?.reason === 'string' && req.body.reason.trim()) ||
        'Posting & messaging privileges restored by administrator';

      const userCheck = await db.query<{ user_id: string }>(
        'SELECT user_id FROM users WHERE user_id = $1',
        [userId]
      );
      if (userCheck.rowCount === 0) {
        throw new NotFoundError('User not found.');
      }

      await db.withTransaction(async (tx) => {
        await tx.query(
          `UPDATE users
           SET is_posting_restricted = FALSE,
               restriction_reason = NULL,
               restricted_at = NULL,
               restricted_by = NULL,
               muted_until = NULL,
               mute_reason = NULL,
               updated_at = CURRENT_TIMESTAMP
           WHERE user_id = $1`,
          [userId]
        );

        await tx.query(
          `UPDATE support_appeals
           SET status = 'APPROVED',
               reviewed_by = $2,
               review_note = $3,
               reviewed_at = CURRENT_TIMESTAMP
           WHERE user_id = $1 AND status = 'PENDING'`,
          [userId, adminId, reason]
        );

        await tx.query(
          `INSERT INTO user_sanctions (
             user_id, issued_by, sanction_type, scope, reason, is_active
           ) VALUES ($1, $2, 'RESTORE_POSTING', 'GLOBAL', $3, FALSE)`,
          [userId, adminId, reason]
        );

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, 'RESTORE_POSTING_PRIVILEGES', 'USER', $2, $3)`,
          [adminId, userId, JSON.stringify({ reason })]
        );

        await notificationsService.createNotification(
          {
            userId,
            type: 'MODERATION_NOTICE',
            title: 'Posting Privileges Restored',
            message:
              'Your posting and messaging privileges have been restored by campus moderation.',
            referenceType: 'USER',
            referenceId: userId,
          },
          tx
        );
      });

      return sendSuccess(
        res,
        {
          userId,
          isPostingRestricted: false,
          mutedUntil: null,
        },
        200,
        'User posting and messaging privileges restored.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// CLUB REQUESTS, USERS, AUDIT LOGS & STATS
// ============================================================================

// GET /api/v1/admin/club-requests
adminUsersRouter.get(
  '/club-requests',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const status = (req.query.status as string | undefined)
        ?.trim()
        .toUpperCase();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (status && status !== 'ALL') {
        params.push(status);
        conditions.push(`cr.status = $${params.length}`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM club_creation_requests cr ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        request_id: string;
        requested_by: string;
        proposed_name: string;
        category: string;
        description: string | null;
        proposal_file_url: string | null;
        status: string;
        reviewed_by: string | null;
        review_note: string | null;
        submitted_at: Date | string;
        reviewed_at: Date | string | null;
        full_name: string;
        username: string;
        university_email: string;
      }>(
        `SELECT cr.request_id, cr.requested_by, cr.proposed_name, cr.category,
                cr.description, cr.proposal_file_url, cr.status, cr.reviewed_by,
                cr.review_note, cr.submitted_at, cr.reviewed_at,
                p.full_name, p.username, u.university_email
         FROM club_creation_requests cr
         INNER JOIN users u ON u.user_id = cr.requested_by
         INNER JOIN profiles p ON p.user_id = cr.requested_by
         ${whereSql}
         ORDER BY cr.submitted_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const items = listRes.rows.map((r) => ({
        requestId: r.request_id,
        requestedBy: r.requested_by,
        requester: {
          userId: r.requested_by,
          fullName: r.full_name,
          username: r.username,
          universityEmail: r.university_email,
        },
        proposedName: r.proposed_name,
        category: r.category,
        description: r.description,
        proposalFileUrl: r.proposal_file_url,
        status: r.status,
        reviewedBy: r.reviewed_by,
        reviewNote: r.review_note,
        submittedAt: new Date(r.submitted_at).toISOString(),
        reviewedAt: r.reviewed_at
          ? new Date(r.reviewed_at).toISOString()
          : null,
      }));

      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/club-requests/:requestId
adminUsersRouter.patch(
  '/club-requests/:requestId',
  validate({ body: reviewClubCreationSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { requestId } = req.params;
      const { status, reviewNote } = req.body;
      const adminId = req.user!.userId;

      const reqCheck = await db.query<{
        request_id: string;
        requested_by: string;
        proposed_name: string;
        category: string;
        description: string | null;
        status: string;
      }>(
        `SELECT request_id, requested_by, proposed_name, category, description, status
         FROM club_creation_requests
         WHERE request_id = $1`,
        [requestId]
      );

      if (reqCheck.rowCount === 0) {
        throw new NotFoundError('Club creation request not found.');
      }

      const clubReq = reqCheck.rows[0];
      if (clubReq.status !== 'PENDING') {
        throw new ConflictError('Club creation request has already been reviewed.');
      }

      if (status === 'APPROVED') {
        const dupClub = await db.query(
          'SELECT club_id FROM clubs WHERE LOWER(name) = LOWER($1)',
          [clubReq.proposed_name]
        );
        if (dupClub.rowCount > 0) {
          throw new ConflictError(
            'A club with this name already exists and cannot be approved again.'
          );
        }
      }

      const result = await db.withTransaction(async (tx) => {
        const upd = await tx.query<{
          request_id: string;
          requested_by: string;
          proposed_name: string;
          category: string;
          description: string | null;
          proposal_file_url: string | null;
          status: string;
          reviewed_by: string | null;
          review_note: string | null;
          submitted_at: Date | string;
          reviewed_at: Date | string;
        }>(
          `UPDATE club_creation_requests
           SET status = $2,
               reviewed_by = $3,
               review_note = $4,
               reviewed_at = CURRENT_TIMESTAMP
           WHERE request_id = $1
           RETURNING request_id, requested_by, proposed_name, category, description,
                     proposal_file_url, status, reviewed_by, review_note, submitted_at, reviewed_at`,
          [requestId, status, adminId, reviewNote ?? null]
        );

        let createdClubId: string | null = null;

        if (status === 'APPROVED') {
          const clubInsert = await tx.query<{ club_id: string }>(
            `INSERT INTO clubs (created_by, creation_request_id, name, category, description, status)
             VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
             RETURNING club_id`,
            [
              clubReq.requested_by,
              requestId,
              clubReq.proposed_name,
              clubReq.category,
              clubReq.description,
            ]
          );
          createdClubId = clubInsert.rows[0].club_id;

          await tx.query(
            `INSERT INTO club_members (club_id, user_id, member_role, status)
             VALUES ($1, $2, 'PRESIDENT', 'ACTIVE')`,
            [createdClubId, clubReq.requested_by]
          );

          await tx.query(
            `UPDATE users
             SET role = CASE WHEN role = 'STUDENT' THEN 'CLUB_LEADER' ELSE role END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [clubReq.requested_by]
          );
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'CLUB_CREATION_REQUEST', $3, $4)`,
          [
            adminId,
            `CLUB_REQUEST_${status}`,
            requestId,
            JSON.stringify({
              proposedName: clubReq.proposed_name,
              createdClubId,
              reviewNote: reviewNote ?? null,
            }),
          ]
        );

        await notificationsService.createNotification(
          {
            userId: clubReq.requested_by,
            type: 'CLUB_REQUEST_UPDATE',
            title:
              status === 'APPROVED'
                ? `Club Approved: ${clubReq.proposed_name}`
                : `Club Proposal Update: ${clubReq.proposed_name}`,
            message:
              status === 'APPROVED'
                ? `Congratulations! Your proposal for "${clubReq.proposed_name}" has been approved and the club is now active.`
                : `Your proposal for "${clubReq.proposed_name}" was not approved.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
            referenceType: 'CLUB',
            referenceId: createdClubId ?? requestId,
          },
          tx
        );

        return { row: upd.rows[0], createdClubId };
      });

      return sendSuccess(res, {
        requestId: result.row.request_id,
        requestedBy: result.row.requested_by,
        proposedName: result.row.proposed_name,
        category: result.row.category,
        description: result.row.description,
        proposalFileUrl: result.row.proposal_file_url,
        status: result.row.status,
        createdClubId: result.createdClubId,
        reviewedBy: result.row.reviewed_by,
        reviewNote: result.row.review_note,
        submittedAt: new Date(result.row.submitted_at).toISOString(),
        reviewedAt: new Date(result.row.reviewed_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// STUDENT EVENT APPROVALS (ADMIN ONLY)
// ============================================================================

const reviewEventSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(1000).optional().nullable(),
});

// GET /api/v1/admin/events
adminUsersRouter.get(
  '/events',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const status = (req.query.status as string | undefined)
        ?.trim()
        .toUpperCase();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (status && status !== 'ALL') {
        params.push(status);
        conditions.push(`e.status = $${params.length}`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM campus_events e ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        event_id: string;
        club_id: string | null;
        club_name: string | null;
        club_logo_url: string | null;
        class_group_id: string | null;
        class_group_title: string | null;
        created_by: string | null;
        title: string;
        description: string;
        location: string;
        start_time: Date | string;
        end_time: Date | string;
        status: 'PENDING' | 'APPROVED' | 'REJECTED';
        reviewed_by: string | null;
        review_note: string | null;
        reviewed_at: Date | string | null;
        created_at: Date | string;
        going_count: string;
        creator_full_name: string | null;
        creator_username: string | null;
        creator_email: string | null;
        creator_avatar_url: string | null;
        creator_department_code: string | null;
      }>(
        `SELECT e.event_id, e.club_id, e.class_group_id, e.created_by,
                c.name AS club_name, c.logo_url AS club_logo_url,
                cg.title AS class_group_title,
                e.title, e.description, e.location, e.start_time, e.end_time,
                e.status, e.reviewed_by, e.review_note, e.reviewed_at, e.created_at,
                (SELECT COUNT(*)::text FROM event_rsvps r WHERE r.event_id = e.event_id) AS going_count,
                p.full_name AS creator_full_name,
                p.username AS creator_username,
                u.university_email AS creator_email,
                p.avatar_url AS creator_avatar_url,
                d.code AS creator_department_code
         FROM campus_events e
         LEFT JOIN clubs c ON c.club_id = e.club_id
         LEFT JOIN class_group cg ON cg.group_id = e.class_group_id
         LEFT JOIN users u ON u.user_id = e.created_by
         LEFT JOIN profiles p ON p.user_id = e.created_by
         LEFT JOIN departments d ON d.department_id = p.department_id
         ${whereSql}
         ORDER BY CASE WHEN e.status = 'PENDING' THEN 0 ELSE 1 END ASC, e.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const items = listRes.rows.map((r) => ({
        eventId: r.event_id,
        clubId: r.club_id ?? null,
        clubName: r.club_name ?? null,
        clubLogoUrl: r.club_logo_url ?? null,
        classGroupId: r.class_group_id ?? null,
        classGroupTitle: r.class_group_title ?? null,
        createdBy: r.created_by ?? null,
        creator: r.created_by
          ? {
              userId: r.created_by,
              fullName: r.creator_full_name || 'Student',
              username: r.creator_username || 'student',
              universityEmail: r.creator_email || undefined,
              avatarUrl: r.creator_avatar_url ?? null,
              departmentCode: r.creator_department_code ?? null,
            }
          : null,
        club: r.club_id
          ? {
              clubId: r.club_id,
              name: r.club_name || 'Campus Club',
              logoUrl: r.club_logo_url ?? null,
            }
          : null,
        title: r.title,
        description: r.description,
        location: r.location,
        startTime: new Date(r.start_time).toISOString(),
        endTime: new Date(r.end_time).toISOString(),
        goingCount: Number(r.going_count ?? 0),
        isGoing: false,
        status: r.status,
        reviewedBy: r.reviewed_by ?? null,
        reviewNote: r.review_note ?? null,
        reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
      }));

      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/events/:eventId
adminUsersRouter.patch(
  '/events/:eventId',
  validate({ body: reviewEventSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = req.params;
      const { status, reviewNote } = req.body as {
        status: 'APPROVED' | 'REJECTED';
        reviewNote?: string | null;
      };
      const adminId = req.user!.userId;

      const existing = await db.query<{
        event_id: string;
        club_id: string | null;
        club_name: string | null;
        club_logo_url: string | null;
        class_group_id: string | null;
        class_group_title: string | null;
        created_by: string | null;
        title: string;
        description: string;
        location: string;
        start_time: Date | string;
        end_time: Date | string;
        status: 'PENDING' | 'APPROVED' | 'REJECTED';
      }>(
        `SELECT e.event_id, e.club_id, c.name AS club_name, c.logo_url AS club_logo_url,
                e.class_group_id, cg.title AS class_group_title,
                e.created_by, e.title, e.description, e.location,
                e.start_time, e.end_time, e.status
         FROM campus_events e
         LEFT JOIN clubs c ON c.club_id = e.club_id
         LEFT JOIN class_group cg ON cg.group_id = e.class_group_id
         WHERE e.event_id = $1`,
        [eventId]
      );

      if (existing.rowCount === 0) {
        throw new NotFoundError('Campus event not found.');
      }

      const ev = existing.rows[0];
      if (ev.status !== 'PENDING') {
        throw new ConflictError('Event has already been reviewed.');
      }

      const updated = await db.withTransaction(async (tx) => {
        const upRes = await tx.query<{
          event_id: string;
          status: 'PENDING' | 'APPROVED' | 'REJECTED';
          reviewed_by: string | null;
          review_note: string | null;
          reviewed_at: Date | string | null;
        }>(
          `UPDATE campus_events
           SET status = $2,
               reviewed_by = $3,
               review_note = $4,
               reviewed_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE event_id = $1
           RETURNING event_id, status, reviewed_by, review_note, reviewed_at`,
          [eventId, status, adminId, reviewNote ?? null]
        );

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'EVENT', $3, $4)`,
          [
            adminId,
            status === 'APPROVED' ? 'APPROVE_EVENT' : 'REJECT_EVENT',
            eventId,
            JSON.stringify({
              title: ev.title,
              reviewNote: reviewNote ?? null,
            }),
          ]
        );

        if (ev.created_by) {
          await notificationsService.createNotification(
            {
              userId: ev.created_by,
              type: 'EVENT_REQUEST_UPDATE',
              title:
                status === 'APPROVED'
                  ? `Event Approved: ${ev.title}`
                  : `Event Not Approved: ${ev.title}`,
              message:
                status === 'APPROVED'
                  ? `Your event "${ev.title}" has been approved and is now live on the Campus Event Calendar.`
                  : `Your event "${ev.title}" was rejected by an administrator.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
              referenceType: 'EVENT',
              referenceId: eventId,
            },
            tx
          );
        }

        if (status === 'APPROVED' && ev.club_id) {
          await tx.query(
            `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
             SELECT m.user_id, 'CLUB_EVENT', $3, $4, 'EVENT', $5
             FROM club_members m
             LEFT JOIN notification_preferences np ON np.user_id = m.user_id
             WHERE m.club_id = $1
               AND m.status = 'ACTIVE'
               AND m.user_id != COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
               AND COALESCE(np.club_events, TRUE) = TRUE`,
            [
              ev.club_id,
              ev.created_by,
              `New Event: ${ev.title}`,
              `${ev.club_name || 'Campus Club'} scheduled "${ev.title}" at ${ev.location || 'Campus'}.`,
              eventId,
            ]
          );
        }

        return upRes.rows[0];
      });

      return sendSuccess(
        res,
        {
          eventId: ev.event_id,
          clubId: ev.club_id ?? null,
          clubName: ev.club_name ?? null,
          clubLogoUrl: ev.club_logo_url ?? null,
          classGroupId: ev.class_group_id ?? null,
          classGroupTitle: ev.class_group_title ?? null,
          createdBy: ev.created_by ?? null,
          club: ev.club_id
            ? {
                clubId: ev.club_id,
                name: ev.club_name || 'Campus Club',
                logoUrl: ev.club_logo_url ?? null,
              }
            : null,
          title: ev.title,
          description: ev.description,
          location: ev.location,
          startTime: new Date(ev.start_time).toISOString(),
          endTime: new Date(ev.end_time).toISOString(),
          status: updated.status,
          reviewedBy: updated.reviewed_by ?? null,
          reviewNote: updated.review_note ?? null,
          reviewedAt: updated.reviewed_at
            ? new Date(updated.reviewed_at).toISOString()
            : null,
        },
        200,
        status === 'APPROVED'
          ? 'Event approved and published to the calendar.'
          : 'Event rejected.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/course-group-requests
adminUsersRouter.get(
  '/course-group-requests',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const status = (req.query.status as string | undefined)
        ?.trim()
        .toUpperCase();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (status && status !== 'ALL') {
        params.push(status);
        conditions.push(`cr.status = $${params.length}`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM course_group_requests cr ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        request_id: string;
        requested_by: string;
        course_code: string;
        normalized_course_code: string;
        course_name: string;
        is_custom_course: boolean;
        description: string | null;
        status: string;
        reviewed_by: string | null;
        review_note: string | null;
        created_group_id: string | null;
        submitted_at: Date | string;
        reviewed_at: Date | string | null;
        full_name: string;
        username: string;
        university_email: string;
      }>(
        `SELECT cr.request_id, cr.requested_by, cr.course_code,
                cr.normalized_course_code, cr.course_name, cr.is_custom_course,
                cr.description, cr.status, cr.reviewed_by, cr.review_note,
                cr.created_group_id, cr.submitted_at, cr.reviewed_at,
                p.full_name, p.username, u.university_email
         FROM course_group_requests cr
         INNER JOIN users u ON u.user_id = cr.requested_by
         INNER JOIN profiles p ON p.user_id = cr.requested_by
         ${whereSql}
         ORDER BY CASE WHEN cr.status = 'PENDING' THEN 0 ELSE 1 END ASC, cr.submitted_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const items = listRes.rows.map((r) => ({
        requestId: r.request_id,
        requestedBy: r.requested_by,
        requester: {
          userId: r.requested_by,
          fullName: r.full_name,
          username: r.username,
          universityEmail: r.university_email,
        },
        courseCode: r.course_code,
        normalizedCourseCode: r.normalized_course_code,
        courseName: r.course_name,
        isCustomCourse: Boolean(r.is_custom_course),
        description: r.description,
        status: r.status,
        reviewedBy: r.reviewed_by,
        reviewNote: r.review_note,
        createdGroupId: r.created_group_id,
        submittedAt: new Date(r.submitted_at).toISOString(),
        reviewedAt: r.reviewed_at
          ? new Date(r.reviewed_at).toISOString()
          : null,
      }));

      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/course-group-requests/:requestId
adminUsersRouter.patch(
  '/course-group-requests/:requestId',
  validate({ body: reviewCourseGroupRequestSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { requestId } = req.params;
      const { status, reviewNote, departmentId, semester, academicYear } =
        req.body;
      const adminId = req.user!.userId;

      const reqCheck = await db.query<{
        request_id: string;
        requested_by: string;
        course_code: string;
        normalized_course_code: string;
        course_name: string;
        is_custom_course: boolean;
        description: string | null;
        status: string;
      }>(
        `SELECT request_id, requested_by, course_code, normalized_course_code,
                course_name, is_custom_course, description, status
         FROM course_group_requests
         WHERE request_id = $1`,
        [requestId]
      );

      if (reqCheck.rowCount === 0) {
        throw new NotFoundError('Course group request not found.');
      }

      const cgReq = reqCheck.rows[0];
      if (cgReq.status !== 'PENDING') {
        throw new ConflictError(
          'Course group request has already been reviewed.'
        );
      }

      if (status === 'APPROVED') {
        const dupGroup = await db.query<{
          group_id: string;
          course_code: string;
          course_name: string;
        }>(
          `SELECT cg.group_id, c.course_code, c.course_name
           FROM class_group cg
           INNER JOIN courses c ON c.course_id = cg.course_id
           WHERE REGEXP_REPLACE(UPPER(c.course_code), '[^A-Z0-9]', '', 'g') = $1
           LIMIT 1`,
          [cgReq.normalized_course_code]
        );
        if (dupGroup.rowCount > 0) {
          throw new ConflictError(
            `The course group "${dupGroup.rows[0].course_code} - ${dupGroup.rows[0].course_name}" is already in the system.`,
            [
              {
                field: 'courseCode',
                issue: 'This course group already exists on the platform.',
              },
            ],
            'COURSE_GROUP_ALREADY_EXISTS'
          );
        }
      }

      const result = await db.withTransaction(async (tx) => {
        let createdGroupId: string | null = null;

        if (status === 'APPROVED') {
          let courseId: string;
          const existingCourse = await tx.query<{ course_id: string }>(
            `SELECT course_id
             FROM courses
             WHERE REGEXP_REPLACE(UPPER(course_code), '[^A-Z0-9]', '', 'g') = $1
             LIMIT 1`,
            [cgReq.normalized_course_code]
          );

          if (existingCourse.rowCount > 0) {
            courseId = existingCourse.rows[0].course_id;
          } else {
            let resolvedDeptId: string | null = null;
            if (departmentId) {
              const deptRes = await tx.query<{ department_id: string }>(
                'SELECT department_id FROM departments WHERE department_id = $1',
                [departmentId]
              );
              resolvedDeptId = deptRes.rows[0]?.department_id ?? null;
            }
            if (!resolvedDeptId) {
              const deptCode = resolveDepartmentCodeForCourseCode(
                cgReq.course_code
              );
              const mappedDept = await tx.query<{ department_id: string }>(
                'SELECT department_id FROM departments WHERE UPPER(code) = UPPER($1) LIMIT 1',
                [deptCode]
              );
              resolvedDeptId = mappedDept.rows[0]?.department_id ?? null;
            }
            if (!resolvedDeptId) {
              const fallbackDept = await tx.query<{ department_id: string }>(
                'SELECT department_id FROM departments ORDER BY name ASC LIMIT 1'
              );
              resolvedDeptId = fallbackDept.rows[0]?.department_id ?? null;
            }
            if (!resolvedDeptId) {
              throw new ValidationError(
                'No academic department is available to assign this course.'
              );
            }

            const courseInsert = await tx.query<{ course_id: string }>(
              `INSERT INTO courses (department_id, course_code, course_name, credit_hours)
               VALUES ($1, $2, $3, 3)
               RETURNING course_id`,
              [resolvedDeptId, cgReq.course_code, cgReq.course_name]
            );
            courseId = courseInsert.rows[0].course_id;
          }

          const now = new Date();
          const groupYear = academicYear ?? now.getFullYear();
          const groupSemester = semester || (now.getMonth() >= 6 ? 'Fall' : 'Spring');
          const groupTitle = `${cgReq.course_code} - ${cgReq.course_name}`;
          const groupDesc =
            cgReq.description ||
            `Official course community for ${groupTitle}. Share lecture notes, study files, and discussions.`;

          const groupInsert = await tx.query<{ group_id: string }>(
            `INSERT INTO class_group (
               course_id, created_by, title, semester, academic_year, description, status
             )
             VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')
             RETURNING group_id`,
            [
              courseId,
              adminId,
              groupTitle,
              groupSemester,
              groupYear,
              groupDesc,
            ]
          );
          createdGroupId = groupInsert.rows[0].group_id;

          await tx.query(
            `INSERT INTO class_group_members (group_id, user_id, member_role)
             VALUES ($1, $2, 'MEMBER')
             ON CONFLICT (group_id, user_id) DO NOTHING`,
            [createdGroupId, cgReq.requested_by]
          );
        }

        const upd = await tx.query<{
          request_id: string;
          requested_by: string;
          course_code: string;
          normalized_course_code: string;
          course_name: string;
          is_custom_course: boolean;
          description: string | null;
          status: string;
          reviewed_by: string | null;
          review_note: string | null;
          created_group_id: string | null;
          submitted_at: Date | string;
          reviewed_at: Date | string;
        }>(
          `UPDATE course_group_requests
           SET status = $2,
               reviewed_by = $3,
               review_note = $4,
               created_group_id = $5,
               reviewed_at = CURRENT_TIMESTAMP
           WHERE request_id = $1
           RETURNING request_id, requested_by, course_code, normalized_course_code,
                     course_name, is_custom_course, description, status,
                     reviewed_by, review_note, created_group_id, submitted_at, reviewed_at`,
          [requestId, status, adminId, reviewNote ?? null, createdGroupId]
        );

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'COURSE_GROUP_REQUEST', $3, $4)`,
          [
            adminId,
            `COURSE_GROUP_REQUEST_${status}`,
            requestId,
            JSON.stringify({
              courseCode: cgReq.course_code,
              courseName: cgReq.course_name,
              isCustomCourse: cgReq.is_custom_course,
              createdGroupId,
              reviewNote: reviewNote ?? null,
            }),
          ]
        );

        await notificationsService.createNotification(
          {
            userId: cgReq.requested_by,
            type: 'COURSE_GROUP_REQUEST_UPDATE',
            title:
              status === 'APPROVED'
                ? `Course Group Approved: ${cgReq.course_code}`
                : `Course Group Request Update: ${cgReq.course_code}`,
            message:
              status === 'APPROVED'
                ? `Your request for "${cgReq.course_code} - ${cgReq.course_name}" was approved! The group is now live and you have been enrolled.`
                : `Your request for "${cgReq.course_code} - ${cgReq.course_name}" was not approved.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
            referenceType:
              status === 'APPROVED' ? 'CLASS_GROUP' : 'COURSE_GROUP_REQUEST',
            referenceId: createdGroupId ?? requestId,
          },
          tx
        );

        return { row: upd.rows[0], createdGroupId };
      });

      return sendSuccess(res, {
        requestId: result.row.request_id,
        requestedBy: result.row.requested_by,
        courseCode: result.row.course_code,
        normalizedCourseCode: result.row.normalized_course_code,
        courseName: result.row.course_name,
        isCustomCourse: Boolean(result.row.is_custom_course),
        description: result.row.description,
        status: result.row.status,
        createdGroupId: result.createdGroupId,
        reviewedBy: result.row.reviewed_by,
        reviewNote: result.row.review_note,
        submittedAt: new Date(result.row.submitted_at).toISOString(),
        reviewedAt: new Date(result.row.reviewed_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/users
adminUsersRouter.get(
  '/users',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const role = (req.query.role as string | undefined)?.trim().toUpperCase();
      const search = (req.query.search as string | undefined)?.trim();
      const filter = (req.query.filter as string | undefined)?.trim().toUpperCase();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (role && role !== 'ALL') {
        params.push(role);
        conditions.push(`u.role = $${params.length}`);
      }

      if (filter === 'RESTRICTED') {
        conditions.push('u.is_posting_restricted = TRUE');
      } else if (filter === 'MUTED') {
        conditions.push('u.muted_until IS NOT NULL AND u.muted_until > CURRENT_TIMESTAMP');
      } else if (filter === 'SUSPENDED') {
        conditions.push('u.is_active = FALSE');
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(u.university_email ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.student_id ILIKE $${params.length})`
        );
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.user_id
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        user_id: string;
        university_email: string;
        role: string;
        email_verified: boolean;
        is_verified: boolean;
        is_active: boolean;
        muted_until: Date | string | null;
        mute_reason: string | null;
        is_posting_restricted: boolean;
        restriction_reason: string | null;
        warnings_count: number;
        created_at: Date | string;
        full_name: string;
        username: string;
        student_id: string | null;
        avatar_url: string | null;
        department_code: string | null;
        department_name: string | null;
      }>(
        `SELECT u.user_id, u.university_email, u.role, u.email_verified,
                u.is_verified, u.is_active,
                u.muted_until, u.mute_reason, u.is_posting_restricted,
                u.restriction_reason, u.warnings_count,
                u.created_at,
                p.full_name, p.username, p.student_id, p.avatar_url,
                d.code AS department_code, d.name AS department_name
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.user_id
         LEFT JOIN departments d ON d.department_id = p.department_id
         ${whereSql}
         ORDER BY u.is_posting_restricted DESC, u.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const users = listRes.rows.map((u) => ({
        userId: u.user_id,
        universityEmail: u.university_email,
        role: u.role,
        emailVerified: u.email_verified,
        isVerified: u.is_verified,
        isActive: u.is_active,
        mutedUntil: u.muted_until
          ? new Date(u.muted_until).toISOString()
          : null,
        muteReason: u.mute_reason,
        isPostingRestricted: Boolean(u.is_posting_restricted),
        restrictionReason: u.restriction_reason,
        warningsCount: Number(u.warnings_count ?? 0),
        createdAt: new Date(u.created_at).toISOString(),
        profile: {
          fullName: u.full_name,
          username: u.username,
          studentId: u.student_id,
          avatarUrl: u.avatar_url,
          departmentCode: u.department_code,
          departmentName: u.department_name,
        },
      }));

      return sendPaginated(res, users, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/users/:userId/dossier
adminUsersRouter.get(
  '/users/:userId/dossier',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const userRes = await db.query<{
        user_id: string;
        university_email: string;
        role: string;
        email_verified: boolean;
        is_verified: boolean;
        is_active: boolean;
        muted_until: Date | string | null;
        mute_reason: string | null;
        is_posting_restricted: boolean;
        restriction_reason: string | null;
        warnings_count: number;
        created_at: Date | string;
        full_name: string | null;
        username: string | null;
        student_id: string | null;
        avatar_url: string | null;
        bio: string | null;
        department_code: string | null;
        department_name: string | null;
      }>(
        `SELECT u.user_id, u.university_email, u.role, u.email_verified,
                u.is_verified, u.is_active, u.muted_until, u.mute_reason,
                u.is_posting_restricted, u.restriction_reason, u.warnings_count,
                u.created_at,
                p.full_name, p.username, p.student_id, p.avatar_url, p.bio,
                d.code AS department_code, d.name AS department_name
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.user_id
         LEFT JOIN departments d ON d.department_id = p.department_id
         WHERE u.user_id = $1`,
        [userId]
      );

      if (userRes.rowCount === 0) {
        throw new NotFoundError('User not found.');
      }

      const u = userRes.rows[0];

      const [countsRes, sanctionsRes, againstRes, submittedRes, appealsRes] =
        await Promise.all([
          db.query<{
            posts_count: string;
            comments_count: string;
            sanctions_count: string;
            reports_against_count: string;
            reports_submitted_count: string;
            dismissed_submitted_count: string;
          }>(
            `SELECT
              (SELECT COUNT(*)::text FROM posts WHERE author_id = $1 AND is_deleted = FALSE) AS posts_count,
              (SELECT COUNT(*)::text FROM post_comments WHERE author_id = $1 AND is_deleted = FALSE) AS comments_count,
              (SELECT COUNT(*)::text FROM user_sanctions WHERE user_id = $1) AS sanctions_count,
              ((SELECT COUNT(*) FROM post_reports r INNER JOIN posts p ON p.post_id = r.post_id LEFT JOIN post_comments c ON c.comment_id = r.comment_id WHERE COALESCE(c.author_id, p.author_id) = $1) +
               (SELECT COUNT(*) FROM chat_reports WHERE offender_id = $1))::text AS reports_against_count,
              ((SELECT COUNT(*) FROM post_reports WHERE reported_by = $1) +
               (SELECT COUNT(*) FROM chat_reports WHERE reported_by = $1))::text AS reports_submitted_count,
              ((SELECT COUNT(*) FROM post_reports WHERE reported_by = $1 AND status = 'DISMISSED') +
               (SELECT COUNT(*) FROM chat_reports WHERE reported_by = $1 AND status = 'DISMISSED'))::text AS dismissed_submitted_count`,
            [userId]
          ),
          db.query<{
            sanction_id: string;
            sanction_type: string;
            reason: string;
            expires_at: Date | string | null;
            is_active: boolean;
            created_at: Date | string;
            issuer_name: string | null;
          }>(
            `SELECT s.sanction_id, s.sanction_type, s.reason, s.expires_at,
                    s.is_active, s.created_at, ip.full_name AS issuer_name
             FROM user_sanctions s
             LEFT JOIN profiles ip ON ip.user_id = s.issued_by
             WHERE s.user_id = $1
             ORDER BY s.created_at DESC
             LIMIT 20`,
            [userId]
          ),
          db.query<{
            report_id: string;
            source_type: string;
            reason: string;
            status: string;
            reported_at: Date | string;
            excerpt: string | null;
          }>(
            `SELECT * FROM (
               SELECT r.report_id, r.target_type::text AS source_type, r.reason, r.status,
                      r.reported_at, COALESCE(c.content, p.content) AS excerpt
               FROM post_reports r
               INNER JOIN posts p ON p.post_id = r.post_id
               LEFT JOIN post_comments c ON c.comment_id = r.comment_id
               WHERE COALESCE(c.author_id, p.author_id) = $1
               UNION ALL
               SELECT cr.report_id, 'CHAT'::text AS source_type, cr.reason, cr.status,
                      cr.reported_at, m.content AS excerpt
               FROM chat_reports cr
               INNER JOIN chat_messages m ON m.message_id = cr.message_id
               WHERE cr.offender_id = $1
             ) combined
             ORDER BY reported_at DESC
             LIMIT 15`,
            [userId]
          ),
          db.query<{
            report_id: string;
            source_type: string;
            reason: string;
            status: string;
            reported_at: Date | string;
          }>(
            `SELECT * FROM (
               SELECT r.report_id, r.target_type::text AS source_type, r.reason, r.status, r.reported_at
               FROM post_reports r
               WHERE r.reported_by = $1
               UNION ALL
               SELECT cr.report_id, 'CHAT'::text AS source_type, cr.reason, cr.status, cr.reported_at
               FROM chat_reports cr
               WHERE cr.reported_by = $1
             ) combined
             ORDER BY reported_at DESC
             LIMIT 15`,
            [userId]
          ),
          db.query<{
            appeal_id: string;
            message: string;
            status: string;
            review_note: string | null;
            created_at: Date | string;
            reviewed_at: Date | string | null;
          }>(
            `SELECT appeal_id, message, status, review_note, created_at, reviewed_at
             FROM support_appeals
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
          ),
        ]);

      const c = countsRes.rows[0];
      return sendSuccess(res, {
        user: {
          userId: u.user_id,
          universityEmail: u.university_email,
          role: u.role,
          emailVerified: u.email_verified,
          isVerified: u.is_verified,
          isActive: u.is_active,
          mutedUntil: u.muted_until
            ? new Date(u.muted_until).toISOString()
            : null,
          muteReason: u.mute_reason,
          isPostingRestricted: Boolean(u.is_posting_restricted),
          restrictionReason: u.restriction_reason,
          warningsCount: Number(u.warnings_count ?? 0),
          createdAt: new Date(u.created_at).toISOString(),
          profile: {
            fullName: u.full_name || 'Student',
            username: u.username || 'student',
            studentId: u.student_id,
            avatarUrl: u.avatar_url,
            bio: u.bio,
            departmentCode: u.department_code,
            departmentName: u.department_name,
          },
        },
        stats: {
          postsCount: Number(c?.posts_count ?? 0),
          commentsCount: Number(c?.comments_count ?? 0),
          sanctionsCount: Number(c?.sanctions_count ?? 0),
          reportsAgainstCount: Number(c?.reports_against_count ?? 0),
          reportsSubmittedCount: Number(c?.reports_submitted_count ?? 0),
          dismissedSubmittedReportsCount: Number(
            c?.dismissed_submitted_count ?? 0
          ),
        },
        sanctions: sanctionsRes.rows.map((s) => ({
          sanctionId: s.sanction_id,
          sanctionType: s.sanction_type,
          reason: s.reason,
          expiresAt: s.expires_at ? new Date(s.expires_at).toISOString() : null,
          isActive: Boolean(s.is_active),
          issuerName: s.issuer_name,
          createdAt: new Date(s.created_at).toISOString(),
        })),
        reportsAgainst: againstRes.rows.map((r) => ({
          reportId: r.report_id,
          sourceType: r.source_type,
          reason: r.reason,
          status: r.status,
          excerpt: r.excerpt,
          reportedAt: new Date(r.reported_at).toISOString(),
        })),
        reportsSubmitted: submittedRes.rows.map((r) => ({
          reportId: r.report_id,
          sourceType: r.source_type,
          reason: r.reason,
          status: r.status,
          reportedAt: new Date(r.reported_at).toISOString(),
        })),
        appeals: appealsRes.rows.map((a) => ({
          appealId: a.appeal_id,
          message: a.message,
          status: a.status,
          reviewNote: a.review_note,
          createdAt: new Date(a.created_at).toISOString(),
          reviewedAt: a.reviewed_at
            ? new Date(a.reviewed_at).toISOString()
            : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/users/:userId/sanction
const directSanctionSchema = z.object({
  actionType: z.enum(['WARNING', 'MUTE', 'RESTRICT_POSTING']),
  durationMinutes: z.number().int().min(5).max(43200).optional(),
  reason: z.string().trim().min(3).max(500),
});

adminUsersRouter.post(
  '/users/:userId/sanction',
  validate({ body: directSanctionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const { actionType, durationMinutes, reason } = req.body;
      const adminId = req.user!.userId;

      const targetRes = await db.query<{ user_id: string; role: string }>(
        'SELECT user_id, role FROM users WHERE user_id = $1',
        [userId]
      );
      if (targetRes.rowCount === 0) {
        throw new NotFoundError('Target user not found.');
      }
      if (targetRes.rows[0].role === 'ADMIN') {
        throw new ForbiddenError(
          'Administrators cannot apply moderation sanctions to another admin account.'
        );
      }

      const sanctionResult = await db.withTransaction(async (tx) => {
        return applyUserSanction(tx, {
          targetUserId: userId,
          adminId,
          sanctionType: actionType,
          reason,
          durationMinutes,
          sourceReportType: 'ADMIN',
          sourceReportId: null,
        });
      });

      return sendSuccess(res, {
        userId,
        actionType,
        reason,
        expiresAt: sanctionResult.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/users/:userId/status
adminUsersRouter.patch(
  '/users/:userId/status',
  validate({ body: updateUserStatusSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const { isActive, reason } = req.body;
      const adminId = req.user!.userId;

      if (userId === adminId) {
        throw new ConflictError(
          'Administrators cannot suspend, change role of, or delete their own account.'
        );
      }

      const updated = await db.query<{
        user_id: string;
        university_email: string;
        is_active: boolean;
      }>(
        `UPDATE users
         SET is_active = $2, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1
         RETURNING user_id, university_email, is_active`,
        [userId, isActive]
      );

      if (updated.rowCount === 0) {
        throw new NotFoundError('User not found.');
      }

      if (!isActive) {
        await db.query(
          `UPDATE refresh_tokens
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId]
        );
        disconnectUserFromChats(userId);
      }

      if (isSupabaseAuthEnabled()) {
        const admin = getSupabaseAdminClient();
        if (admin) {
          try {
            await admin.auth.admin.updateUserById(userId, {
              ban_duration: isActive ? 'none' : '876000h',
            });
          } catch {
            // Non-fatal: public.users.is_active remains authoritative
          }
        }
      }

      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, $2, 'USER', $3, $4)`,
        [
          adminId,
          isActive ? 'REACTIVATE_USER' : 'SUSPEND_USER',
          userId,
          JSON.stringify({ reason: reason ?? null }),
        ]
      );

      return sendSuccess(res, {
        userId: updated.rows[0].user_id,
        universityEmail: updated.rows[0].university_email,
        isActive: updated.rows[0].is_active,
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/users/:userId/role
adminUsersRouter.patch(
  '/users/:userId/role',
  validate({ body: updateUserRoleSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const { role } = req.body;
      const adminId = req.user!.userId;

      if (userId === adminId) {
        throw new ConflictError(
          'Administrators cannot suspend, change role of, or delete their own account.'
        );
      }

      const updated = await db.query<{
        user_id: string;
        university_email: string;
        role: string;
      }>(
        `UPDATE users
         SET role = $2, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1
         RETURNING user_id, university_email, role`,
        [userId, role]
      );

      if (updated.rowCount === 0) {
        throw new NotFoundError('User not found.');
      }

      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, 'CHANGE_USER_ROLE', 'USER', $2, $3)`,
        [adminId, userId, JSON.stringify({ newRole: role })]
      );

      return sendSuccess(res, {
        userId: updated.rows[0].user_id,
        universityEmail: updated.rows[0].university_email,
        role: updated.rows[0].role,
      });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/admin/users/:userId
adminUsersRouter.delete(
  '/users/:userId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const adminId = req.user!.userId;

      if (userId === adminId) {
        throw new ConflictError(
          'Administrators cannot suspend, change role of, or delete their own account.'
        );
      }

      const clubOwnerCheck = await db.query(
        'SELECT club_id FROM clubs WHERE created_by = $1 LIMIT 1',
        [userId]
      );
      if (clubOwnerCheck.rowCount > 0) {
        throw new ConflictError(
          'Cannot delete a user who is the creator of existing clubs. Reassign or remove their clubs first.'
        );
      }

      const deleted = await db.query(
        'DELETE FROM users WHERE user_id = $1 RETURNING user_id',
        [userId]
      );
      if (deleted.rowCount === 0) {
        throw new NotFoundError('User not found.');
      }

      disconnectUserFromChats(userId);

      if (isSupabaseAuthEnabled()) {
        const admin = getSupabaseAdminClient();
        if (admin) {
          try {
            await admin.auth.admin.deleteUser(userId);
          } catch {
            // Non-fatal if user was already removed from Supabase Auth
          }
        }
      }

      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, 'DELETE_USER', 'USER', $2, $3)`,
        [adminId, userId, JSON.stringify({ deletedUserId: userId })]
      );

      return sendSuccess(
        res,
        { userId, deleted: true },
        200,
        'User account permanently removed.'
      );
    } catch (err) {
      next(err);
    }
  }
);
