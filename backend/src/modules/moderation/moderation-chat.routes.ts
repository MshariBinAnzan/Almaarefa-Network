import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import {
  broadcastChatMessageDeleted,
} from '../chat/chat.routes.js';
import {
  HIGH_PRIORITY_THRESHOLD,
  parseAttachments,
  cleanupUnreferencedLocalUpload,
  applyUserSanction,
  chatReportActionSchema,
  escalateReportSchema,
} from './moderation.shared.js';

export const adminChatReportsRouter = Router();

// ============================================================================
// GROUP & CHAT ANTI-SPAM MODERATION (/api/v1/admin/chat-reports)
// ============================================================================

// GET /api/v1/admin/chat-reports
adminChatReportsRouter.get(
  '/chat-reports',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const status = (req.query.status as string | undefined)
        ?.trim()
        .toUpperCase();
      const sort = ((req.query.sort as string | undefined) || 'urgent')
        .trim()
        .toLowerCase();
      const escalatedOnly =
        String(req.query.escalatedOnly || '').trim().toLowerCase() === 'true' ||
        status === 'ESCALATED';
      const grouped =
        String(req.query.grouped || '').trim().toLowerCase() === 'true';

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (status && status !== 'ALL' && status !== 'ESCALATED') {
        if (!['PENDING', 'RESOLVED', 'DISMISSED'].includes(status)) {
          throw new ValidationError(
            'Invalid status filter. Must be PENDING, ESCALATED, RESOLVED, or DISMISSED.',
            [
              {
                field: 'status',
                issue: 'Must be PENDING, ESCALATED, RESOLVED, or DISMISSED',
              },
            ]
          );
        }
        params.push(status);
        conditions.push(`cr.status = $${params.length}`);
      } else if (status === 'ESCALATED') {
        conditions.push(`cr.status = 'PENDING'`);
      }

      if (escalatedOnly) {
        conditions.push(`cr.is_escalated = TRUE`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM chat_reports cr ${whereSql}`,
        params
      );
      const totalRawCount = Number(countRes.rows[0]?.count ?? 0);

      const queryLimit = grouped ? 500 : limit;
      const queryOffset = grouped ? 0 : offset;
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const chatOrderSql =
        sort === 'oldest'
          ? 'cr.reported_at ASC'
          : sort === 'newest'
          ? 'cr.reported_at DESC'
          : `CASE WHEN cr.status = 'PENDING' THEN 0 ELSE 1 END ASC,
             cr.is_escalated DESC,
             (
               SELECT COUNT(DISTINCT cr2.reported_by)
               FROM chat_reports cr2
               WHERE cr2.message_id = cr.message_id
             ) DESC,
             cr.reported_at DESC`;

      const listRes = await db.query<{
        report_id: string;
        message_id: string;
        room_type: 'COURSE' | 'CLUB';
        room_id: string;
        room_title: string | null;
        reported_by: string;
        offender_id: string;
        reason: string;
        description: string | null;
        status: string;
        resolution_action: string | null;
        review_note: string | null;
        is_escalated: boolean;
        escalated_at: Date | string | null;
        internal_notes: string | null;
        reported_at: Date | string;
        reviewed_at: Date | string | null;
        msg_content: string;
        msg_attachments: unknown;
        msg_is_deleted: boolean;
        msg_is_quarantined: boolean;
        msg_created_at: Date | string;
        reporter_name: string;
        reporter_username: string;
        offender_name: string;
        offender_username: string;
        offender_avatar_url: string | null;
        offender_dept_code: string | null;
        offender_email: string;
        offender_warnings: number;
        offender_muted_until: Date | string | null;
        offender_restricted: boolean;
        unique_reporter_count: string;
      }>(
        `SELECT cr.report_id, cr.message_id, cr.room_type, cr.room_id,
                COALESCE(cg.title, cl.name, 'Campus Chat Room') AS room_title,
                cr.reported_by, cr.offender_id, cr.reason, cr.description,
                cr.status, cr.resolution_action, cr.review_note,
                cr.is_escalated, cr.escalated_at, cr.internal_notes,
                cr.reported_at, cr.reviewed_at,
                m.content AS msg_content,
                m.attachments AS msg_attachments,
                m.is_deleted AS msg_is_deleted,
                m.is_quarantined AS msg_is_quarantined,
                m.created_at AS msg_created_at,
                rep_p.full_name AS reporter_name,
                rep_p.username AS reporter_username,
                off_p.full_name AS offender_name,
                off_p.username AS offender_username,
                off_p.avatar_url AS offender_avatar_url,
                off_dept.code AS offender_dept_code,
                off_u.university_email AS offender_email,
                off_u.warnings_count AS offender_warnings,
                off_u.muted_until AS offender_muted_until,
                off_u.is_posting_restricted AS offender_restricted,
                (
                  SELECT COUNT(DISTINCT cr2.reported_by)::text
                  FROM chat_reports cr2
                  WHERE cr2.message_id = cr.message_id
                ) AS unique_reporter_count
         FROM chat_reports cr
         INNER JOIN chat_messages m ON m.message_id = cr.message_id
         INNER JOIN profiles rep_p ON rep_p.user_id = cr.reported_by
         INNER JOIN users off_u ON off_u.user_id = cr.offender_id
         INNER JOIN profiles off_p ON off_p.user_id = cr.offender_id
         LEFT JOIN departments off_dept ON off_dept.department_id = off_p.department_id
         LEFT JOIN class_group cg ON cr.room_type = 'COURSE' AND cg.group_id = cr.room_id
         LEFT JOIN clubs cl ON cr.room_type = 'CLUB' AND cl.club_id = cr.room_id
         ${whereSql}
         ORDER BY ${chatOrderSql}
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, queryLimit, queryOffset]
      );

      const formatted = listRes.rows.map((r) => {
        const uniqueReporterCount = Number(r.unique_reporter_count ?? 1);
        return {
          reportId: r.report_id,
          messageId: r.message_id,
          roomType: r.room_type === 'COURSE' ? 'course' : 'club',
          roomId: r.room_id,
          roomTitle: r.room_title || 'Campus Chat Room',
          reason: r.reason,
          description: r.description,
          status: r.status,
          resolutionAction: r.resolution_action,
          reviewNote: r.review_note,
          isEscalated: Boolean(r.is_escalated),
          escalatedAt: r.escalated_at
            ? new Date(r.escalated_at).toISOString()
            : null,
          internalNotes: r.internal_notes ?? null,
          reportedAt: new Date(r.reported_at).toISOString(),
          reviewedAt: r.reviewed_at
            ? new Date(r.reviewed_at).toISOString()
            : null,
          uniqueReporterCount,
          isHighPriority: uniqueReporterCount >= HIGH_PRIORITY_THRESHOLD,
          isQuarantined: Boolean(r.msg_is_quarantined) && !r.msg_is_deleted,
          message: {
            messageId: r.message_id,
            content: r.msg_content,
            attachments: parseAttachments(r.msg_attachments),
            isDeleted: Boolean(r.msg_is_deleted),
            isQuarantined: Boolean(r.msg_is_quarantined),
            createdAt: new Date(r.msg_created_at).toISOString(),
          },
          reporter: {
            userId: r.reported_by,
            fullName: r.reporter_name,
            username: r.reporter_username,
          },
          offender: {
            userId: r.offender_id,
            fullName: r.offender_name,
            username: r.offender_username,
            avatarUrl: r.offender_avatar_url,
            departmentCode: r.offender_dept_code,
            universityEmail: r.offender_email,
            warningsCount: Number(r.offender_warnings ?? 0),
            mutedUntil: r.offender_muted_until
              ? new Date(r.offender_muted_until).toISOString()
              : null,
            isPostingRestricted: Boolean(r.offender_restricted),
          },
        };
      });

      if (grouped) {
        type ChatItem = (typeof formatted)[number];
        const groups = new Map<
          string,
          ChatItem & {
            reportIds: string[];
            reasonCounts: Record<string, number>;
            reporters: Array<{
              reportId: string;
              userId: string;
              fullName: string;
              username: string;
              reason: string;
              description: string | null;
              reportedAt: string;
            }>;
          }
        >();

        for (const item of formatted) {
          const key = `${item.messageId}:${item.status}`;
          let g = groups.get(key);
          if (!g) {
            g = {
              ...item,
              reportIds: [],
              reasonCounts: {},
              reporters: [],
            };
            groups.set(key, g);
          }
          g.reportIds.push(item.reportId);
          g.isEscalated = g.isEscalated || item.isEscalated;
          if (!g.escalatedAt && item.escalatedAt) g.escalatedAt = item.escalatedAt;
          if (!g.internalNotes && item.internalNotes) g.internalNotes = item.internalNotes;
          g.reasonCounts[item.reason] = (g.reasonCounts[item.reason] || 0) + 1;
          g.reporters.push({
            reportId: item.reportId,
            userId: item.reporter.userId,
            fullName: item.reporter.fullName,
            username: item.reporter.username,
            reason: item.reason,
            description: item.description,
            reportedAt: item.reportedAt,
          });
        }

        const groupedItems = Array.from(groups.values()).map((g) => {
          const { reasonCounts, ...rest } = g;
          return {
            ...rest,
            reasonBreakdown: Object.entries(reasonCounts).map(
              ([reason, count]) => ({ reason, count })
            ),
          };
        });

        const paged = groupedItems.slice(offset, offset + limit);
        return sendPaginated(res, paged, page, limit, groupedItems.length);
      }

      return sendPaginated(res, formatted, page, limit, totalRawCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/chat-reports/:reportId (Includes surrounding chat context)
adminChatReportsRouter.get(
  '/chat-reports/:reportId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportId } = req.params;

      const repRes = await db.query<{
        report_id: string;
        message_id: string;
        room_type: 'COURSE' | 'CLUB';
        room_id: string;
        room_title: string | null;
        reported_by: string;
        offender_id: string;
        reason: string;
        description: string | null;
        status: string;
        resolution_action: string | null;
        review_note: string | null;
        is_escalated: boolean;
        escalated_at: Date | string | null;
        internal_notes: string | null;
        reported_at: Date | string;
        reviewed_at: Date | string | null;
        msg_content: string;
        msg_attachments: unknown;
        msg_is_deleted: boolean;
        msg_is_quarantined: boolean;
        msg_created_at: Date | string;
        reporter_name: string;
        reporter_username: string;
        offender_name: string;
        offender_username: string;
        offender_avatar_url: string | null;
        offender_dept_code: string | null;
        offender_email: string;
        offender_warnings: number;
        offender_muted_until: Date | string | null;
        offender_restricted: boolean;
      }>(
        `SELECT cr.report_id, cr.message_id, cr.room_type, cr.room_id,
                COALESCE(cg.title, cl.name, 'Campus Chat Room') AS room_title,
                cr.reported_by, cr.offender_id, cr.reason, cr.description,
                cr.status, cr.resolution_action, cr.review_note,
                cr.is_escalated, cr.escalated_at, cr.internal_notes,
                cr.reported_at, cr.reviewed_at,
                m.content AS msg_content,
                m.attachments AS msg_attachments,
                m.is_deleted AS msg_is_deleted,
                m.is_quarantined AS msg_is_quarantined,
                m.created_at AS msg_created_at,
                rep_p.full_name AS reporter_name,
                rep_p.username AS reporter_username,
                off_p.full_name AS offender_name,
                off_p.username AS offender_username,
                off_p.avatar_url AS offender_avatar_url,
                off_dept.code AS offender_dept_code,
                off_u.university_email AS offender_email,
                off_u.warnings_count AS offender_warnings,
                off_u.muted_until AS offender_muted_until,
                off_u.is_posting_restricted AS offender_restricted
         FROM chat_reports cr
         INNER JOIN chat_messages m ON m.message_id = cr.message_id
         INNER JOIN profiles rep_p ON rep_p.user_id = cr.reported_by
         INNER JOIN users off_u ON off_u.user_id = cr.offender_id
         INNER JOIN profiles off_p ON off_p.user_id = cr.offender_id
         LEFT JOIN departments off_dept ON off_dept.department_id = off_p.department_id
         LEFT JOIN class_group cg ON cr.room_type = 'COURSE' AND cg.group_id = cr.room_id
         LEFT JOIN clubs cl ON cr.room_type = 'CLUB' AND cl.club_id = cr.room_id
         WHERE cr.report_id = $1`,
        [reportId]
      );

      if (repRes.rowCount === 0) {
        throw new NotFoundError('Chat report not found.');
      }

      const r = repRes.rows[0];
      const msgCreatedAtIso = new Date(r.msg_created_at).toISOString();

      const beforeRes = await db.query<{
        message_id: string;
        sender_id: string;
        sender_name: string;
        sender_username: string;
        sender_role: string;
        content: string;
        attachments: unknown;
        is_deleted: boolean;
        created_at: Date | string;
      }>(
        `SELECT m.message_id, m.sender_id, p.full_name AS sender_name,
                p.username AS sender_username, u.role AS sender_role,
                m.content, m.attachments, m.is_deleted, m.created_at
         FROM chat_messages m
         INNER JOIN users u ON u.user_id = m.sender_id
         INNER JOIN profiles p ON p.user_id = m.sender_id
         WHERE m.room_type = $1
           AND m.room_id = $2
           AND m.message_id <> $3
           AND m.created_at <= $4::timestamptz
         ORDER BY m.created_at DESC
         LIMIT 6`,
        [r.room_type, r.room_id, r.message_id, msgCreatedAtIso]
      );

      const afterRes = await db.query<{
        message_id: string;
        sender_id: string;
        sender_name: string;
        sender_username: string;
        sender_role: string;
        content: string;
        attachments: unknown;
        is_deleted: boolean;
        created_at: Date | string;
      }>(
        `SELECT m.message_id, m.sender_id, p.full_name AS sender_name,
                p.username AS sender_username, u.role AS sender_role,
                m.content, m.attachments, m.is_deleted, m.created_at
         FROM chat_messages m
         INNER JOIN users u ON u.user_id = m.sender_id
         INNER JOIN profiles p ON p.user_id = m.sender_id
         WHERE m.room_type = $1
           AND m.room_id = $2
           AND m.message_id <> $3
           AND m.created_at >= $4::timestamptz
         ORDER BY m.created_at ASC
         LIMIT 6`,
        [r.room_type, r.room_id, r.message_id, msgCreatedAtIso]
      );

      const formatCtx = (
        row: (typeof beforeRes.rows)[number],
        isReported = false
      ) => ({
        messageId: row.message_id,
        senderId: row.sender_id,
        senderName: row.sender_name,
        senderUsername: row.sender_username,
        senderRole: row.sender_role,
        content: row.content,
        attachments: parseAttachments(row.attachments),
        isDeleted: Boolean(row.is_deleted),
        isReportedMessage: isReported,
        createdAt: new Date(row.created_at).toISOString(),
      });

      const reportedContextItem = {
        messageId: r.message_id,
        senderId: r.offender_id,
        senderName: r.offender_name,
        senderUsername: r.offender_username,
        senderRole: 'STUDENT',
        content: r.msg_content,
        attachments: parseAttachments(r.msg_attachments),
        isDeleted: Boolean(r.msg_is_deleted),
        isReportedMessage: true,
        createdAt: msgCreatedAtIso,
      };

      const contextMessages = [
        ...beforeRes.rows.reverse().map((row) => formatCtx(row, false)),
        reportedContextItem,
        ...afterRes.rows.map((row) => formatCtx(row, false)),
      ];

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(DISTINCT reported_by)::text AS count
         FROM chat_reports
         WHERE message_id = $1`,
        [r.message_id]
      );
      const uniqueReporterCount = Number(countRes.rows[0]?.count ?? 1);

      const allReportersRes = await db.query<{
        report_id: string;
        reported_by: string;
        full_name: string;
        username: string;
        reason: string;
        description: string | null;
        status: string;
        reported_at: Date | string;
      }>(
        `SELECT cr2.report_id, cr2.reported_by, p2.full_name, p2.username,
                cr2.reason, cr2.description, cr2.status, cr2.reported_at
         FROM chat_reports cr2
         INNER JOIN profiles p2 ON p2.user_id = cr2.reported_by
         WHERE cr2.message_id = $1
         ORDER BY cr2.reported_at DESC`,
        [r.message_id]
      );

      return sendSuccess(res, {
        reportId: r.report_id,
        messageId: r.message_id,
        roomType: r.room_type === 'COURSE' ? 'course' : 'club',
        roomId: r.room_id,
        roomTitle: r.room_title || 'Campus Chat Room',
        reason: r.reason,
        description: r.description,
        status: r.status,
        resolutionAction: r.resolution_action,
        reviewNote: r.review_note,
        isEscalated: Boolean(r.is_escalated),
        escalatedAt: r.escalated_at
          ? new Date(r.escalated_at).toISOString()
          : null,
        internalNotes: r.internal_notes ?? null,
        reportedAt: new Date(r.reported_at).toISOString(),
        reviewedAt: r.reviewed_at
          ? new Date(r.reviewed_at).toISOString()
          : null,
        uniqueReporterCount,
        isHighPriority: uniqueReporterCount >= HIGH_PRIORITY_THRESHOLD,
        isQuarantined: Boolean(r.msg_is_quarantined) && !r.msg_is_deleted,
        message: {
          messageId: r.message_id,
          content: r.msg_content,
          attachments: parseAttachments(r.msg_attachments),
          isDeleted: Boolean(r.msg_is_deleted),
          isQuarantined: Boolean(r.msg_is_quarantined),
          createdAt: msgCreatedAtIso,
        },
        reporter: {
          userId: r.reported_by,
          fullName: r.reporter_name,
          username: r.reporter_username,
        },
        allReporters: allReportersRes.rows.map((rr) => ({
          reportId: rr.report_id,
          userId: rr.reported_by,
          fullName: rr.full_name,
          username: rr.username,
          reason: rr.reason,
          description: rr.description,
          status: rr.status,
          reportedAt: new Date(rr.reported_at).toISOString(),
        })),
        offender: {
          userId: r.offender_id,
          fullName: r.offender_name,
          username: r.offender_username,
          avatarUrl: r.offender_avatar_url,
          departmentCode: r.offender_dept_code,
          universityEmail: r.offender_email,
          warningsCount: Number(r.offender_warnings ?? 0),
          mutedUntil: r.offender_muted_until
            ? new Date(r.offender_muted_until).toISOString()
            : null,
          isPostingRestricted: Boolean(r.offender_restricted),
        },
        contextMessages,
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/chat-reports/:reportId/escalate
adminChatReportsRouter.patch(
  '/chat-reports/:reportId/escalate',
  validate({ body: escalateReportSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportId } = req.params;
      const { isEscalated, internalNotes } = req.body;
      const adminId = req.user!.userId;

      const repRes = await db.query<{
        report_id: string;
        message_id: string;
      }>(
        `SELECT report_id, message_id
         FROM chat_reports
         WHERE report_id = $1`,
        [reportId]
      );
      if (repRes.rowCount === 0) {
        throw new NotFoundError('Chat report not found.');
      }

      const rep = repRes.rows[0];
      const escalatedAt = isEscalated ? new Date().toISOString() : null;
      const cleanNotes =
        internalNotes === undefined ? undefined : (internalNotes || null);

      await db.withTransaction(async (tx) => {
        if (cleanNotes !== undefined) {
          await tx.query(
            `UPDATE chat_reports
             SET is_escalated = $1,
                 escalated_at = CASE WHEN $1 THEN COALESCE(escalated_at, $2::timestamptz) ELSE NULL END,
                 escalated_by = CASE WHEN $1 THEN $3::uuid ELSE NULL END,
                 internal_notes = $6
             WHERE (message_id = $4 AND status = 'PENDING') OR report_id = $5`,
            [isEscalated, escalatedAt, adminId, rep.message_id, reportId, cleanNotes]
          );
        } else {
          await tx.query(
            `UPDATE chat_reports
             SET is_escalated = $1,
                 escalated_at = CASE WHEN $1 THEN COALESCE(escalated_at, $2::timestamptz) ELSE NULL END,
                 escalated_by = CASE WHEN $1 THEN $3::uuid ELSE NULL END
             WHERE (message_id = $4 AND status = 'PENDING') OR report_id = $5`,
            [isEscalated, escalatedAt, adminId, rep.message_id, reportId]
          );
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'CHAT_MESSAGE', $3, $4)`,
          [
            adminId,
            isEscalated ? 'CHAT_REPORT_ESCALATED' : 'CHAT_REPORT_NOTE_UPDATED',
            rep.message_id,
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

// POST /api/v1/admin/chat-reports/bulk-action
const bulkChatReportActionSchema = z.object({
  reportIds: z.array(z.string().uuid()).min(1).max(50),
  actionType: z.enum(['DISMISS', 'DELETE_MESSAGE']),
  reason: z.string().trim().min(3).max(500),
});

adminChatReportsRouter.post(
  '/chat-reports/bulk-action',
  validate({ body: bulkChatReportActionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportIds, actionType, reason } = req.body;
      const adminId = req.user!.userId;

      const foundRes = await db.query<{
        report_id: string;
        message_id: string;
        room_type: 'COURSE' | 'CLUB';
        room_id: string;
      }>(
        `SELECT report_id, message_id, room_type, room_id
         FROM chat_reports
         WHERE report_id = ANY($1::uuid[])`,
        [reportIds]
      );

      if (foundRes.rowCount === 0) {
        throw new NotFoundError('No matching chat reports found.');
      }

      const uniqueMsgs = new Map<
        string,
        { messageId: string; roomType: 'COURSE' | 'CLUB'; roomId: string }
      >();
      for (const row of foundRes.rows) {
        if (!uniqueMsgs.has(row.message_id)) {
          uniqueMsgs.set(row.message_id, {
            messageId: row.message_id,
            roomType: row.room_type,
            roomId: row.room_id,
          });
        }
      }

      await db.withTransaction(async (tx) => {
        const newStatus = actionType === 'DISMISS' ? 'DISMISSED' : 'RESOLVED';
        const resAction = actionType === 'DISMISS' ? 'DISMISS' : 'DELETE';

        for (const msg of uniqueMsgs.values()) {
          if (actionType === 'DELETE_MESSAGE') {
            await tx.query(
              `UPDATE chat_messages
               SET is_deleted = TRUE, is_quarantined = FALSE, deleted_by = $2
               WHERE message_id = $1`,
              [msg.messageId, adminId]
            );
          } else {
            await tx.query(
              `UPDATE chat_messages
               SET is_quarantined = FALSE, quarantined_at = NULL
               WHERE message_id = $1`,
              [msg.messageId]
            );
          }

          await tx.query(
            `UPDATE chat_reports
             SET status = $1,
                 resolution_action = $2,
                 reviewed_by = $3,
                 review_note = $4,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE message_id = $5 AND status = 'PENDING'`,
            [newStatus, resAction, adminId, reason, msg.messageId]
          );
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'BULK_CHAT_REPORTS', $3, $4)`,
          [
            adminId,
            `BULK_CHAT_MODERATION_${actionType}`,
            foundRes.rows[0].message_id,
            JSON.stringify({
              processedMessages: uniqueMsgs.size,
              reportCount: foundRes.rowCount,
              reason,
            }),
          ]
        );
      });

      if (actionType === 'DELETE_MESSAGE') {
        for (const msg of uniqueMsgs.values()) {
          broadcastChatMessageDeleted(msg.roomType, msg.roomId, msg.messageId);
        }
      }

      return sendSuccess(res, {
        processedCount: uniqueMsgs.size,
        actionType,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/chat-reports/:reportId/action
adminChatReportsRouter.post(
  '/chat-reports/:reportId/action',
  validate({ body: chatReportActionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportId } = req.params;
      const adminId = req.user!.userId;
      const {
        actionType,
        reason,
        durationMinutes,
        deleteMessage,
        unhideMessage,
      } = req.body;

      const repRes = await db.query<{
        report_id: string;
        message_id: string;
        room_type: 'COURSE' | 'CLUB';
        room_id: string;
        offender_id: string;
      }>(
        `SELECT report_id, message_id, room_type, room_id, offender_id
         FROM chat_reports
         WHERE report_id = $1`,
        [reportId]
      );
      if (repRes.rowCount === 0) {
        throw new NotFoundError('Chat report not found.');
      }

      const report = repRes.rows[0];
      if (actionType !== 'DISMISS' && report.offender_id === adminId) {
        throw new ConflictError(
          'Administrators cannot sanction their own account.'
        );
      }

      const result = await db.withTransaction(async (tx) => {
        const newStatus = actionType === 'DISMISS' ? 'DISMISSED' : 'RESOLVED';

        if (actionType === 'DISMISS') {
          await tx.query(
            `UPDATE chat_reports
             SET status = 'DISMISSED',
                 resolution_action = $2,
                 reviewed_by = $3,
                 review_note = $4,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE message_id = $1 AND (report_id = $5 OR status = 'PENDING')`,
            [
              report.message_id,
              unhideMessage ? 'UNHIDE' : 'DISMISS',
              adminId,
              reason,
              reportId,
            ]
          );

          if (unhideMessage) {
            await tx.query(
              `UPDATE chat_messages
               SET is_quarantined = FALSE,
                   quarantined_at = NULL
               WHERE message_id = $1`,
              [report.message_id]
            );
          }
        } else {
          await tx.query(
            `UPDATE chat_reports
             SET status = 'RESOLVED',
                 resolution_action = $2,
                 reviewed_by = $3,
                 review_note = $4,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE message_id = $1 AND (report_id = $5 OR status = 'PENDING')`,
            [report.message_id, actionType, adminId, reason, reportId]
          );
        }

        if (deleteMessage && actionType !== 'DISMISS') {
          await tx.query(
            `UPDATE chat_messages
             SET is_deleted = TRUE,
                 deleted_at = CURRENT_TIMESTAMP,
                 deleted_by = $2
             WHERE message_id = $1`,
            [report.message_id, adminId]
          );
        }

        let sanctionResult: { expiresAt: string | null } | null = null;
        if (actionType === 'WARN') {
          sanctionResult = await applyUserSanction(tx, {
            targetUserId: report.offender_id,
            adminId,
            sanctionType: 'WARNING',
            reason,
            sourceReportType: 'CHAT_REPORT',
            sourceReportId: reportId,
          });
        } else if (actionType === 'MUTE') {
          sanctionResult = await applyUserSanction(tx, {
            targetUserId: report.offender_id,
            adminId,
            sanctionType: 'MUTE',
            reason,
            durationMinutes: durationMinutes ?? 60,
            sourceReportType: 'CHAT_REPORT',
            sourceReportId: reportId,
          });
        } else if (actionType === 'RESTRICT_POSTING') {
          sanctionResult = await applyUserSanction(tx, {
            targetUserId: report.offender_id,
            adminId,
            sanctionType: 'RESTRICT_POSTING',
            reason,
            sourceReportType: 'CHAT_REPORT',
            sourceReportId: reportId,
          });
        }

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, $2, 'CHAT_MESSAGE', $3, $4)`,
          [
            adminId,
            actionType === 'DISMISS' && unhideMessage
              ? 'CHAT_MODERATION_UNHIDE'
              : `CHAT_MODERATION_${actionType}`,
            report.message_id,
            JSON.stringify({
              reportId,
              offenderId: report.offender_id,
              reason,
              deleteMessage: Boolean(deleteMessage && actionType !== 'DISMISS'),
              unhideMessage: Boolean(unhideMessage && actionType === 'DISMISS'),
              durationMinutes:
                actionType === 'MUTE' ? (durationMinutes ?? 60) : null,
            }),
          ]
        );

        return { newStatus, sanctionResult };
      });

      if (deleteMessage && actionType !== 'DISMISS') {
        broadcastChatMessageDeleted(
          report.room_type,
          report.room_id,
          report.message_id
        );
      }

      return sendSuccess(
        res,
        {
          reportId,
          messageId: report.message_id,
          actionType,
          status: result.newStatus,
          messageDeleted: Boolean(deleteMessage && actionType !== 'DISMISS'),
          messageUnhidden: Boolean(unhideMessage && actionType === 'DISMISS'),
          mutedUntil: result.sanctionResult?.expiresAt ?? null,
        },
        200,
        'Chat moderation action executed successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);
