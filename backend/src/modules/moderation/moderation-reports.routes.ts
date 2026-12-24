import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../../config/db.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import {
  HIGH_PRIORITY_THRESHOLD,
  parseAttachments,
} from './moderation.shared.js';

export const adminReportsRouter = Router();

// ============================================================================
// ADMIN CONTENT REPORTS QUEUE & INSPECTOR (/api/v1/admin/reports*)
// ============================================================================

// GET /api/v1/admin/reports
adminReportsRouter.get(
  '/reports',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const status = (req.query.status as string | undefined)
        ?.trim()
        .toUpperCase();
      const targetType = (req.query.targetType as string | undefined)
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
        conditions.push(`r.status = $${params.length}`);
      } else if (status === 'ESCALATED') {
        conditions.push(`r.status = 'PENDING'`);
      }

      if (escalatedOnly) {
        conditions.push(`r.is_escalated = TRUE`);
      }

      if (targetType && targetType !== 'ALL') {
        if (!['POST', 'COMMENT'].includes(targetType)) {
          throw new ValidationError(
            'Invalid targetType filter. Must be ALL, POST, or COMMENT.',
            [{ field: 'targetType', issue: 'Must be ALL, POST, or COMMENT' }]
          );
        }
        params.push(targetType);
        conditions.push(`r.target_type = $${params.length}`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM post_reports r ${whereSql}`,
        params
      );
      const totalRawCount = Number(countRes.rows[0]?.count ?? 0);

      const queryLimit = grouped ? 500 : limit;
      const queryOffset = grouped ? 0 : offset;
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const orderSql =
        sort === 'oldest'
          ? 'r.reported_at ASC'
          : sort === 'newest'
          ? 'r.reported_at DESC'
          : `CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END ASC,
             r.is_escalated DESC,
             CASE
               WHEN r.target_type = 'COMMENT' AND r.comment_id IS NOT NULL THEN (
                 SELECT COUNT(DISTINCT r2.reported_by)
                 FROM post_reports r2
                 WHERE r2.comment_id = r.comment_id AND r2.target_type = 'COMMENT'
               )
               ELSE (
                 SELECT COUNT(DISTINCT r2.reported_by)
                 FROM post_reports r2
                 WHERE r2.post_id = r.post_id AND r2.target_type = 'POST'
               )
             END DESC,
             r.reported_at DESC`;

      const listRes = await db.query<{
        report_id: string;
        target_type: 'POST' | 'COMMENT';
        post_id: string;
        comment_id: string | null;
        reported_by: string;
        reason: string;
        description: string | null;
        status: string;
        reviewed_by: string | null;
        review_note: string | null;
        is_escalated: boolean;
        escalated_at: Date | string | null;
        internal_notes: string | null;
        reported_at: Date | string;
        reviewed_at: Date | string | null;
        reporter_name: string;
        reporter_username: string;
        reporter_email: string;
        post_content: string;
        post_attachments: unknown;
        post_type: string;
        post_is_deleted: boolean;
        post_moderation_status: string;
        post_created_at: Date | string;
        post_author_id: string;
        post_author_name: string;
        post_author_username: string;
        post_author_avatar_url: string | null;
        post_author_dept_code: string | null;
        post_author_email: string;
        post_author_warnings: number;
        post_author_muted_until: Date | string | null;
        post_author_restricted: boolean;
        post_author_active: boolean;
        comment_content: string | null;
        comment_is_deleted: boolean | null;
        comment_is_quarantined: boolean | null;
        comment_created_at: Date | string | null;
        comment_author_id: string | null;
        comment_author_name: string | null;
        comment_author_username: string | null;
        comment_author_avatar_url: string | null;
        comment_author_dept_code: string | null;
        comment_author_email: string | null;
        comment_author_warnings: number | null;
        comment_author_muted_until: Date | string | null;
        comment_author_restricted: boolean | null;
        comment_author_active: boolean | null;
        unique_reporter_count: string;
      }>(
        `SELECT r.report_id, r.target_type, r.post_id, r.comment_id, r.reported_by,
                r.reason, r.description, r.status, r.reviewed_by, r.review_note,
                r.is_escalated, r.escalated_at, r.internal_notes,
                r.reported_at, r.reviewed_at,
                rep_prof.full_name AS reporter_name,
                rep_prof.username AS reporter_username,
                rep_u.university_email AS reporter_email,
                p.content AS post_content,
                p.attachments AS post_attachments,
                p.post_type,
                p.is_deleted AS post_is_deleted,
                p.moderation_status AS post_moderation_status,
                p.created_at AS post_created_at,
                p.author_id AS post_author_id,
                auth_prof.full_name AS post_author_name,
                auth_prof.username AS post_author_username,
                auth_prof.avatar_url AS post_author_avatar_url,
                auth_dept.code AS post_author_dept_code,
                auth_u.university_email AS post_author_email,
                auth_u.warnings_count AS post_author_warnings,
                auth_u.muted_until AS post_author_muted_until,
                auth_u.is_posting_restricted AS post_author_restricted,
                auth_u.is_active AS post_author_active,
                c.content AS comment_content,
                c.is_deleted AS comment_is_deleted,
                c.is_quarantined AS comment_is_quarantined,
                c.created_at AS comment_created_at,
                c.author_id AS comment_author_id,
                c_prof.full_name AS comment_author_name,
                c_prof.username AS comment_author_username,
                c_prof.avatar_url AS comment_author_avatar_url,
                c_dept.code AS comment_author_dept_code,
                c_u.university_email AS comment_author_email,
                c_u.warnings_count AS comment_author_warnings,
                c_u.muted_until AS comment_author_muted_until,
                c_u.is_posting_restricted AS comment_author_restricted,
                c_u.is_active AS comment_author_active,
                CASE
                  WHEN r.target_type = 'COMMENT' AND r.comment_id IS NOT NULL THEN (
                    SELECT COUNT(DISTINCT r2.reported_by)::text
                    FROM post_reports r2
                    WHERE r2.comment_id = r.comment_id AND r2.target_type = 'COMMENT'
                  )
                  ELSE (
                    SELECT COUNT(DISTINCT r2.reported_by)::text
                    FROM post_reports r2
                    WHERE r2.post_id = r.post_id AND r2.target_type = 'POST'
                  )
                END AS unique_reporter_count
         FROM post_reports r
         INNER JOIN users rep_u ON rep_u.user_id = r.reported_by
         INNER JOIN profiles rep_prof ON rep_prof.user_id = r.reported_by
         INNER JOIN posts p ON p.post_id = r.post_id
         INNER JOIN users auth_u ON auth_u.user_id = p.author_id
         INNER JOIN profiles auth_prof ON auth_prof.user_id = p.author_id
         LEFT JOIN departments auth_dept ON auth_dept.department_id = auth_prof.department_id
         LEFT JOIN post_comments c ON c.comment_id = r.comment_id
         LEFT JOIN users c_u ON c_u.user_id = c.author_id
         LEFT JOIN profiles c_prof ON c_prof.user_id = c.author_id
         LEFT JOIN departments c_dept ON c_dept.department_id = c_prof.department_id
         ${whereSql}
         ORDER BY ${orderSql}
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, queryLimit, queryOffset]
      );

      const formattedRows = listRes.rows.map((r) => {
        const uniqueReporterCount = Number(r.unique_reporter_count ?? 1);
        const isComment = r.target_type === 'COMMENT' && Boolean(r.comment_id);
        const offenderId = isComment
          ? (r.comment_author_id ?? r.post_author_id)
          : r.post_author_id;
        const isQuarantined = isComment
          ? Boolean(r.comment_is_quarantined)
          : r.post_moderation_status === 'PENDING' && !r.post_is_deleted;
        return {
          reportId: r.report_id,
          targetType: r.target_type,
          postId: r.post_id,
          commentId: r.comment_id,
          reportedBy: r.reported_by,
          uniqueReporterCount,
          isHighPriority: uniqueReporterCount >= HIGH_PRIORITY_THRESHOLD,
          isQuarantined,
          isEscalated: Boolean(r.is_escalated),
          escalatedAt: r.escalated_at
            ? new Date(r.escalated_at).toISOString()
            : null,
          internalNotes: r.internal_notes ?? null,
          reporter: {
            userId: r.reported_by,
            fullName: r.reporter_name,
            username: r.reporter_username,
            universityEmail: r.reporter_email,
          },
          offender: {
            userId: offenderId,
            fullName: isComment
              ? (r.comment_author_name ?? r.post_author_name)
              : r.post_author_name,
            username: isComment
              ? (r.comment_author_username ?? r.post_author_username)
              : r.post_author_username,
            avatarUrl: isComment
              ? (r.comment_author_avatar_url ?? r.post_author_avatar_url)
              : r.post_author_avatar_url,
            departmentCode: isComment
              ? (r.comment_author_dept_code ?? r.post_author_dept_code)
              : r.post_author_dept_code,
            universityEmail: isComment
              ? (r.comment_author_email ?? r.post_author_email)
              : r.post_author_email,
            warningsCount: Number(
              isComment
                ? (r.comment_author_warnings ?? 0)
                : (r.post_author_warnings ?? 0)
            ),
            mutedUntil: isComment
              ? r.comment_author_muted_until
                ? new Date(r.comment_author_muted_until).toISOString()
                : null
              : r.post_author_muted_until
                ? new Date(r.post_author_muted_until).toISOString()
                : null,
            isPostingRestricted: Boolean(
              isComment ? r.comment_author_restricted : r.post_author_restricted
            ),
            isActive: Boolean(
              isComment ? r.comment_author_active : r.post_author_active
            ),
          },
          post: {
            postId: r.post_id,
            content: r.post_content,
            attachments: parseAttachments(r.post_attachments),
            postType: r.post_type,
            isDeleted: r.post_is_deleted,
            moderationStatus: r.post_moderation_status,
            createdAt: new Date(r.post_created_at).toISOString(),
            authorId: r.post_author_id,
            authorName: r.post_author_name,
            authorUsername: r.post_author_username,
          },
          comment: isComment
            ? {
                commentId: r.comment_id!,
                content: r.comment_content ?? '',
                isDeleted: Boolean(r.comment_is_deleted),
                isQuarantined: Boolean(r.comment_is_quarantined),
                createdAt: r.comment_created_at
                  ? new Date(r.comment_created_at).toISOString()
                  : null,
                authorId: r.comment_author_id,
                authorName: r.comment_author_name,
                authorUsername: r.comment_author_username,
              }
            : null,
          reason: r.reason,
          description: r.description,
          status: r.status,
          reviewedBy: r.reviewed_by,
          reviewNote: r.review_note,
          reportedAt: new Date(r.reported_at).toISOString(),
          reviewedAt: r.reviewed_at
            ? new Date(r.reviewed_at).toISOString()
            : null,
        };
      });

      if (grouped) {
        type FormattedItem = (typeof formattedRows)[number];
        const groups = new Map<
          string,
          FormattedItem & {
            reportIds: string[];
            reasonCounts: Record<string, number>;
            reporters: Array<{
              reportId: string;
              userId: string;
              fullName: string;
              username: string;
              universityEmail: string;
              reason: string;
              description: string | null;
              reportedAt: string;
            }>;
          }
        >();

        for (const item of formattedRows) {
          const key =
            item.targetType === 'COMMENT' && item.commentId
              ? `COMMENT:${item.commentId}:${item.status}`
              : `POST:${item.postId}:${item.status}`;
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
            universityEmail: item.reporter.universityEmail,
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

      return sendPaginated(res, formattedRows, page, limit, totalRawCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/reports/:reportId
adminReportsRouter.get(
  '/reports/:reportId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reportId } = req.params;
      const rRes = await db.query<{
        report_id: string;
        target_type: 'POST' | 'COMMENT';
        post_id: string;
        comment_id: string | null;
        reported_by: string;
        reason: string;
        description: string | null;
        status: string;
        reviewed_by: string | null;
        review_note: string | null;
        is_escalated: boolean;
        escalated_at: Date | string | null;
        internal_notes: string | null;
        reported_at: Date | string;
        reviewed_at: Date | string | null;
        reporter_name: string;
        reporter_username: string;
        reporter_email: string;
        post_content: string;
        post_attachments: unknown;
        post_type: string;
        post_is_deleted: boolean;
        post_moderation_status: string;
        post_created_at: Date | string;
        post_author_id: string;
        post_author_name: string;
        post_author_username: string;
        post_author_avatar_url: string | null;
        post_author_dept_code: string | null;
        post_author_email: string;
        post_author_warnings: number;
        post_author_muted_until: Date | string | null;
        post_author_restricted: boolean;
        comment_content: string | null;
        comment_is_deleted: boolean | null;
        comment_is_quarantined: boolean | null;
        comment_created_at: Date | string | null;
        comment_author_id: string | null;
        comment_author_name: string | null;
        comment_author_username: string | null;
        comment_author_avatar_url: string | null;
        comment_author_dept_code: string | null;
        comment_author_email: string | null;
        comment_author_warnings: number | null;
        comment_author_muted_until: Date | string | null;
        comment_author_restricted: boolean | null;
      }>(
        `SELECT r.report_id, r.target_type, r.post_id, r.comment_id, r.reported_by,
                r.reason, r.description, r.status, r.reviewed_by, r.review_note,
                r.is_escalated, r.escalated_at, r.internal_notes,
                r.reported_at, r.reviewed_at,
                rep_prof.full_name AS reporter_name,
                rep_prof.username AS reporter_username,
                rep_u.university_email AS reporter_email,
                p.content AS post_content,
                p.attachments AS post_attachments,
                p.post_type,
                p.is_deleted AS post_is_deleted,
                p.moderation_status AS post_moderation_status,
                p.created_at AS post_created_at,
                p.author_id AS post_author_id,
                auth_prof.full_name AS post_author_name,
                auth_prof.username AS post_author_username,
                auth_prof.avatar_url AS post_author_avatar_url,
                auth_dept.code AS post_author_dept_code,
                auth_u.university_email AS post_author_email,
                auth_u.warnings_count AS post_author_warnings,
                auth_u.muted_until AS post_author_muted_until,
                auth_u.is_posting_restricted AS post_author_restricted,
                c.content AS comment_content,
                c.is_deleted AS comment_is_deleted,
                c.is_quarantined AS comment_is_quarantined,
                c.created_at AS comment_created_at,
                c.author_id AS comment_author_id,
                c_prof.full_name AS comment_author_name,
                c_prof.username AS comment_author_username,
                c_prof.avatar_url AS comment_author_avatar_url,
                c_dept.code AS comment_author_dept_code,
                c_u.university_email AS comment_author_email,
                c_u.warnings_count AS comment_author_warnings,
                c_u.muted_until AS comment_author_muted_until,
                c_u.is_posting_restricted AS comment_author_restricted
         FROM post_reports r
         INNER JOIN users rep_u ON rep_u.user_id = r.reported_by
         INNER JOIN profiles rep_prof ON rep_prof.user_id = r.reported_by
         INNER JOIN posts p ON p.post_id = r.post_id
         INNER JOIN users auth_u ON auth_u.user_id = p.author_id
         INNER JOIN profiles auth_prof ON auth_prof.user_id = p.author_id
         LEFT JOIN departments auth_dept ON auth_dept.department_id = auth_prof.department_id
         LEFT JOIN post_comments c ON c.comment_id = r.comment_id
         LEFT JOIN users c_u ON c_u.user_id = c.author_id
         LEFT JOIN profiles c_prof ON c_prof.user_id = c.author_id
         LEFT JOIN departments c_dept ON c_dept.department_id = c_prof.department_id
         WHERE r.report_id = $1`,
        [reportId]
      );

      if (rRes.rowCount === 0) {
        throw new NotFoundError('Report not found.');
      }

      const r = rRes.rows[0];
      const isComment = r.target_type === 'COMMENT' && Boolean(r.comment_id);
      const offenderId = isComment
        ? (r.comment_author_id ?? r.post_author_id)
        : r.post_author_id;

      const countRes = await db.query<{ count: string }>(
        isComment
          ? `SELECT COUNT(DISTINCT reported_by)::text AS count
             FROM post_reports
             WHERE comment_id = $1 AND target_type = 'COMMENT'`
          : `SELECT COUNT(DISTINCT reported_by)::text AS count
             FROM post_reports
             WHERE post_id = $1 AND target_type = 'POST'`,
        [isComment ? r.comment_id : r.post_id]
      );
      const uniqueReporterCount = Number(countRes.rows[0]?.count ?? 1);

      const historyRes = await db.query<{
        sanction_id: string;
        sanction_type: string;
        reason: string;
        created_at: Date | string;
      }>(
        `SELECT sanction_id, sanction_type, reason, created_at
         FROM user_sanctions
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 5`,
        [offenderId]
      );

      const allReportersRes = await db.query<{
        report_id: string;
        reported_by: string;
        full_name: string;
        username: string;
        university_email: string;
        reason: string;
        description: string | null;
        status: string;
        reported_at: Date | string;
      }>(
        isComment
          ? `SELECT r2.report_id, r2.reported_by, p2.full_name, p2.username,
                    u2.university_email, r2.reason, r2.description, r2.status, r2.reported_at
             FROM post_reports r2
             INNER JOIN users u2 ON u2.user_id = r2.reported_by
             INNER JOIN profiles p2 ON p2.user_id = r2.reported_by
             WHERE r2.comment_id = $1 AND r2.target_type = 'COMMENT'
             ORDER BY r2.reported_at DESC`
          : `SELECT r2.report_id, r2.reported_by, p2.full_name, p2.username,
                    u2.university_email, r2.reason, r2.description, r2.status, r2.reported_at
             FROM post_reports r2
             INNER JOIN users u2 ON u2.user_id = r2.reported_by
             INNER JOIN profiles p2 ON p2.user_id = r2.reported_by
             WHERE r2.post_id = $1 AND r2.target_type = 'POST'
             ORDER BY r2.reported_at DESC`,
        [isComment ? r.comment_id : r.post_id]
      );

      const isQuarantined = isComment
        ? Boolean(r.comment_is_quarantined)
        : r.post_moderation_status === 'PENDING' && !r.post_is_deleted;

      return sendSuccess(res, {
        reportId: r.report_id,
        targetType: r.target_type,
        postId: r.post_id,
        commentId: r.comment_id,
        uniqueReporterCount,
        isHighPriority: uniqueReporterCount >= HIGH_PRIORITY_THRESHOLD,
        isQuarantined,
        isEscalated: Boolean(r.is_escalated),
        escalatedAt: r.escalated_at
          ? new Date(r.escalated_at).toISOString()
          : null,
        internalNotes: r.internal_notes ?? null,
        reason: r.reason,
        description: r.description,
        status: r.status,
        reviewNote: r.review_note,
        reportedAt: new Date(r.reported_at).toISOString(),
        reviewedAt: r.reviewed_at
          ? new Date(r.reviewed_at).toISOString()
          : null,
        reporter: {
          userId: r.reported_by,
          fullName: r.reporter_name,
          username: r.reporter_username,
          universityEmail: r.reporter_email,
        },
        allReporters: allReportersRes.rows.map((rr) => ({
          reportId: rr.report_id,
          userId: rr.reported_by,
          fullName: rr.full_name,
          username: rr.username,
          universityEmail: rr.university_email,
          reason: rr.reason,
          description: rr.description,
          status: rr.status,
          reportedAt: new Date(rr.reported_at).toISOString(),
        })),
        offender: {
          userId: offenderId,
          fullName: isComment
            ? (r.comment_author_name ?? r.post_author_name)
            : r.post_author_name,
          username: isComment
            ? (r.comment_author_username ?? r.post_author_username)
            : r.post_author_username,
          avatarUrl: isComment
            ? (r.comment_author_avatar_url ?? r.post_author_avatar_url)
            : r.post_author_avatar_url,
          departmentCode: isComment
            ? (r.comment_author_dept_code ?? r.post_author_dept_code)
            : r.post_author_dept_code,
          universityEmail: isComment
            ? (r.comment_author_email ?? r.post_author_email)
            : r.post_author_email,
          warningsCount: Number(
            isComment
              ? (r.comment_author_warnings ?? 0)
              : (r.post_author_warnings ?? 0)
          ),
          mutedUntil: isComment
            ? r.comment_author_muted_until
              ? new Date(r.comment_author_muted_until).toISOString()
              : null
            : r.post_author_muted_until
              ? new Date(r.post_author_muted_until).toISOString()
              : null,
          isPostingRestricted: Boolean(
            isComment ? r.comment_author_restricted : r.post_author_restricted
          ),
          recentSanctions: historyRes.rows.map((s) => ({
            sanctionId: s.sanction_id,
            sanctionType: s.sanction_type,
            reason: s.reason,
            createdAt: new Date(s.created_at).toISOString(),
          })),
        },
        post: {
          postId: r.post_id,
          content: r.post_content,
          attachments: parseAttachments(r.post_attachments),
          postType: r.post_type,
          isDeleted: r.post_is_deleted,
          createdAt: new Date(r.post_created_at).toISOString(),
          authorId: r.post_author_id,
          authorName: r.post_author_name,
          authorUsername: r.post_author_username,
        },
        comment: isComment
          ? {
              commentId: r.comment_id!,
              content: r.comment_content ?? '',
              isDeleted: Boolean(r.comment_is_deleted),
              createdAt: r.comment_created_at
                ? new Date(r.comment_created_at).toISOString()
                : null,
              authorId: r.comment_author_id,
              authorName: r.comment_author_name,
              authorUsername: r.comment_author_username,
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  }
);
