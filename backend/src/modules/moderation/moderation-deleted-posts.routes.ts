import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../../config/db.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import { notificationsService } from '../notifications/notifications.service.js';
import {
  parseAttachments,
  cleanupUnreferencedLocalUpload,
} from './moderation.shared.js';

export const adminDeletedPostsRouter = Router();

// ============================================================================
// DELETED POSTS VAULT (SOFT DELETE VISIBILITY, RESTORE & PURGE)
// ============================================================================

// GET /api/v1/admin/deleted-posts
adminDeletedPostsRouter.get(
  '/deleted-posts',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );
      const search = (req.query.search as string | undefined)?.trim();

      const conditions: string[] = ['p.is_deleted = TRUE'];
      const params: unknown[] = [];

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(p.content ILIKE $${params.length} OR auth_prof.full_name ILIKE $${params.length} OR COALESCE(p.deletion_reason, '') ILIKE $${params.length})`
        );
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM posts p
         INNER JOIN profiles auth_prof ON auth_prof.user_id = p.author_id
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        post_id: string;
        post_type: string;
        visibility: string;
        content: string;
        attachments: unknown;
        created_at: Date | string;
        deleted_at: Date | string | null;
        deletion_reason: string | null;
        author_id: string;
        author_name: string;
        author_username: string;
        author_avatar_url: string | null;
        author_is_verified: boolean;
        author_dept_name: string | null;
        deleted_by_id: string | null;
        deleted_by_name: string | null;
        deleted_by_username: string | null;
        deleted_by_role: string | null;
      }>(
        `SELECT p.post_id, p.post_type, p.visibility, p.content, p.attachments,
                p.created_at, p.deleted_at, p.deletion_reason,
                p.author_id,
                auth_prof.full_name AS author_name,
                auth_prof.username AS author_username,
                auth_prof.avatar_url AS author_avatar_url,
                auth_u.is_verified AS author_is_verified,
                d.name AS author_dept_name,
                p.deleted_by AS deleted_by_id,
                del_prof.full_name AS deleted_by_name,
                del_prof.username AS deleted_by_username,
                del_u.role AS deleted_by_role
         FROM posts p
         INNER JOIN users auth_u ON auth_u.user_id = p.author_id
         INNER JOIN profiles auth_prof ON auth_prof.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = auth_prof.department_id
         LEFT JOIN users del_u ON del_u.user_id = p.deleted_by
         LEFT JOIN profiles del_prof ON del_prof.user_id = p.deleted_by
         ${whereSql}
         ORDER BY p.deleted_at DESC NULLS LAST, p.updated_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const items = listRes.rows.map((row) => ({
        postId: row.post_id,
        postType: row.post_type,
        visibility: row.visibility,
        content: row.content,
        attachments: parseAttachments(row.attachments),
        createdAt: new Date(row.created_at).toISOString(),
        deletedAt: row.deleted_at
          ? new Date(row.deleted_at).toISOString()
          : null,
        deletionReason: row.deletion_reason,
        author: {
          userId: row.author_id,
          fullName: row.author_name,
          username: row.author_username,
          avatarUrl: row.author_avatar_url,
          isVerified: Boolean(row.author_is_verified),
          departmentName: row.author_dept_name || 'Almaarefa University',
        },
        deletedBy: row.deleted_by_id
          ? {
              userId: row.deleted_by_id,
              fullName: row.deleted_by_name || 'Unknown User',
              username: row.deleted_by_username || 'user',
              role: row.deleted_by_role || 'STUDENT',
            }
          : null,
      }));

      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/deleted-posts/:postId/restore
adminDeletedPostsRouter.post(
  '/deleted-posts/:postId/restore',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const adminId = req.user!.userId;

      const existing = await db.query<{
        post_id: string;
        author_id: string;
        is_deleted: boolean;
      }>(
        'SELECT post_id, author_id, is_deleted FROM posts WHERE post_id = $1',
        [postId]
      );
      if (existing.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }
      if (!existing.rows[0].is_deleted) {
        throw new ConflictError('This post is already active.');
      }

      await db.withTransaction(async (tx) => {
        await tx.query(
          `UPDATE posts
           SET is_deleted = FALSE,
               moderation_status = 'APPROVED',
               deleted_at = NULL,
               deleted_by = NULL,
               deletion_reason = NULL,
               updated_at = CURRENT_TIMESTAMP
           WHERE post_id = $1`,
          [postId]
        );

        await tx.query(
          `INSERT INTO post_moderation_actions (post_id, admin_id, action_type, reason)
           VALUES ($1, $2, 'APPROVE_POST', 'Restored from Deleted Posts vault')`,
          [postId, adminId]
        );

        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, 'RESTORE_POST', 'POST', $2, $3)`,
          [
            adminId,
            postId,
            JSON.stringify({ authorId: existing.rows[0].author_id }),
          ]
        );

        await notificationsService.createNotification(
          {
            userId: existing.rows[0].author_id,
            type: 'MODERATION_NOTICE',
            title: 'Post Restored',
            message:
              'A post you or moderation previously removed has been restored by an administrator.',
            referenceType: 'POST',
            referenceId: postId,
          },
          tx
        );
      });

      return sendSuccess(
        res,
        { postId, restored: true },
        200,
        'Post restored successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/admin/deleted-posts/:postId/purge
adminDeletedPostsRouter.delete(
  '/deleted-posts/:postId/purge',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const adminId = req.user!.userId;

      const existing = await db.query<{
        post_id: string;
        author_id: string;
        content: string;
        attachments: unknown;
        is_deleted: boolean;
        deleted_by: string | null;
        deletion_reason: string | null;
      }>(
        `SELECT post_id, author_id, content, attachments, is_deleted, deleted_by, deletion_reason
         FROM posts
         WHERE post_id = $1`,
        [postId]
      );

      if (existing.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }
      const post = existing.rows[0];
      if (!post.is_deleted) {
        throw new ConflictError(
          'Only soft-deleted posts can be permanently purged.'
        );
      }

      const attachments = parseAttachments(post.attachments);

      await db.withTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
           VALUES ($1, 'PURGE_POST', 'POST', $2, $3)`,
          [
            adminId,
            postId,
            JSON.stringify({
              authorId: post.author_id,
              contentExcerpt: post.content.slice(0, 300),
              attachmentCount: attachments.length,
              deletedBy: post.deleted_by,
              deletionReason: post.deletion_reason,
            }),
          ]
        );

        await tx.query('DELETE FROM posts WHERE post_id = $1', [postId]);
      });

      // Clean up local files that are no longer referenced anywhere
      for (const att of attachments) {
        if (!att?.url) continue;
        const refRes = await db.query<{ count: string }>(
          `SELECT (
             (SELECT COUNT(*) FROM posts WHERE attachments::text ILIKE $1) +
             (SELECT COUNT(*) FROM club_files WHERE file_url = $2) +
             (SELECT COUNT(*) FROM course_group_files WHERE file_url = $2)
           )::text AS count`,
          [`%${att.url}%`, att.url]
        );
        if (Number(refRes.rows[0]?.count ?? 0) === 0) {
          cleanupUnreferencedLocalUpload(att.url);
        }
      }

      return sendSuccess(
        res,
        { postId, purged: true },
        200,
        'Post permanently purged.'
      );
    } catch (err) {
      next(err);
    }
  }
);
