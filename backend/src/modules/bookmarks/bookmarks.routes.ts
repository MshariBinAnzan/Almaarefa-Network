import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { authenticate } from '../../middlewares/auth.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendCreated,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import {
  ModerationStatus,
  PostAttachment,
  PostType,
} from '../../../../shared/types/index.js';

const router = Router();
const uuidSchema = z.string().uuid('postId must be a valid UUID');

interface RawBookmarkedPostRow {
  post_id: string;
  author_id: string;
  author_full_name: string;
  author_username: string;
  author_avatar_url: string | null;
  author_is_verified: boolean;
  author_department_name: string | null;
  author_department_code: string | null;
  club_id: string | null;
  class_group_id: string | null;
  post_type: PostType;
  content: string;
  attachments: PostAttachment[] | string | null;
  moderation_status: ModerationStatus;
  created_at: Date | string;
  updated_at: Date | string;
  bookmarked_at: Date | string;
  likes_count: string | number;
  comments_count: string | number;
  has_liked: boolean;
}

function formatBookmarkedPost(row: RawBookmarkedPostRow) {
  let parsedAttachments: PostAttachment[] = [];
  if (Array.isArray(row.attachments)) {
    parsedAttachments = row.attachments;
  } else if (typeof row.attachments === 'string') {
    try {
      parsedAttachments = JSON.parse(row.attachments);
    } catch {
      parsedAttachments = [];
    }
  }

  return {
    postId: row.post_id,
    authorId: row.author_id,
    author: {
      userId: row.author_id,
      fullName: row.author_full_name,
      username: row.author_username,
      avatarUrl: row.author_avatar_url,
      isVerified: Boolean(row.author_is_verified),
      departmentName: row.author_department_name || 'Almaarefa University',
      departmentCode: row.author_department_code || null,
    },
    clubId: row.club_id,
    classGroupId: row.class_group_id,
    postType: row.post_type,
    content: row.content,
    attachments: parsedAttachments,
    isBookmarked: true,
    bookmarkedAt: new Date(row.bookmarked_at).toISOString(),
    stats: {
      likesCount: Number(row.likes_count ?? 0),
      commentsCount: Number(row.comments_count ?? 0),
      hasLiked: Boolean(row.has_liked),
      hasBookmarked: true,
    },
    moderationStatus: row.moderation_status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

// GET /api/v1/bookmarks
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM post_bookmarks b
         INNER JOIN posts p ON p.post_id = b.post_id
         WHERE b.user_id = $1
           AND p.is_deleted = FALSE
           AND p.moderation_status = 'APPROVED'`,
        [userId]
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const listRes = await db.query<RawBookmarkedPostRow>(
        `SELECT p.post_id, p.author_id,
                pr.full_name AS author_full_name,
                pr.username AS author_username,
                pr.avatar_url AS author_avatar_url,
                u.is_verified AS author_is_verified,
                d.name AS author_department_name,
                d.code AS author_department_code,
                p.club_id, p.class_group_id, p.post_type, p.content, p.attachments,
                p.moderation_status, p.created_at, p.updated_at,
                b.created_at AS bookmarked_at,
                (SELECT COUNT(*)::text FROM post_reactions r WHERE r.post_id = p.post_id) AS likes_count,
                (SELECT COUNT(*)::text FROM post_comments c WHERE c.post_id = p.post_id AND c.is_deleted = FALSE AND c.is_quarantined = FALSE) AS comments_count,
                EXISTS (
                  SELECT 1 FROM post_reactions r2
                  WHERE r2.post_id = p.post_id AND r2.user_id = $1
                ) AS has_liked
         FROM post_bookmarks b
         INNER JOIN posts p ON p.post_id = b.post_id
         INNER JOIN users u ON u.user_id = p.author_id
         INNER JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         WHERE b.user_id = $1
           AND p.is_deleted = FALSE
           AND p.moderation_status = 'APPROVED'
         ORDER BY b.created_at DESC
         LIMIT $2 OFFSET $3`,
        [userId, limit, offset]
      );

      const items = listRes.rows.map(formatBookmarkedPost);
      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/bookmarks/:postId
router.post(
  '/:postId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.postId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid postId parameter.', [
          { field: 'postId', issue: 'postId must be a valid UUID' },
        ]);
      }
      const postId = parsedId.data;
      const userId = req.user!.userId;

      const postCheck = await db.query(
        `SELECT post_id FROM posts
         WHERE post_id = $1 AND is_deleted = FALSE AND moderation_status = 'APPROVED'`,
        [postId]
      );
      if (postCheck.rowCount === 0) {
        throw new NotFoundError('Post not found or has been deleted.');
      }

      const inserted = await db.query<{ created_at: Date | string }>(
        `INSERT INTO post_bookmarks (user_id, post_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, post_id) DO NOTHING
         RETURNING created_at`,
        [userId, postId]
      );

      let bookmarkedAt: string;
      if (inserted.rowCount > 0) {
        bookmarkedAt = new Date(inserted.rows[0].created_at).toISOString();
        return sendCreated(
          res,
          { postId, isBookmarked: true, bookmarkedAt },
          'Post saved to bookmarks.'
        );
      }

      const existing = await db.query<{ created_at: Date | string }>(
        `SELECT created_at FROM post_bookmarks WHERE user_id = $1 AND post_id = $2`,
        [userId, postId]
      );
      bookmarkedAt = existing.rows[0]
        ? new Date(existing.rows[0].created_at).toISOString()
        : new Date().toISOString();

      return sendSuccess(
        res,
        { postId, isBookmarked: true, bookmarkedAt },
        200,
        'Post is already bookmarked.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/bookmarks/:postId
router.delete(
  '/:postId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.postId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid postId parameter.', [
          { field: 'postId', issue: 'postId must be a valid UUID' },
        ]);
      }
      const postId = parsedId.data;
      const userId = req.user!.userId;

      await db.query(
        'DELETE FROM post_bookmarks WHERE user_id = $1 AND post_id = $2',
        [userId, postId]
      );

      return sendSuccess(
        res,
        { postId, isBookmarked: false },
        200,
        'Bookmark removed.'
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
