import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { authenticate, requireCanWrite } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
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
import { canManageClub } from '../clubs/clubs.routes.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { evaluateWatchlistText } from '../moderation/watchlist.service.js';
import { safeHttpUrlSchema } from '../../utils/url.js';

const router = Router();

const attachmentSchema = z.object({
  type: z.enum(['IMAGE', 'DOCUMENT']),
  url: safeHttpUrlSchema('Attachment URL must be a valid HTTP or HTTPS URL', 1000),
  name: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().max(150).optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
});

function inferAttachmentMimeType(att: PostAttachment): string {
  if (att.mimeType && att.mimeType.trim()) {
    return att.mimeType.trim().toLowerCase();
  }
  const lower = (att.name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.zip')) return 'application/zip';
  return att.type === 'IMAGE' ? 'image/png' : 'application/octet-stream';
}

async function syncCourseGroupFilesForPost(
  postId: string,
  classGroupId: string | null,
  uploadedBy: string,
  attachments: PostAttachment[]
): Promise<void> {
  await db.query('DELETE FROM course_group_files WHERE post_id = $1', [postId]);
  if (!classGroupId || !attachments || attachments.length === 0) {
    return;
  }
  for (const att of attachments) {
    await db.query(
      `INSERT INTO course_group_files (
         group_id, post_id, uploaded_by, file_name, file_url, mime_type, attachment_type, size_bytes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        classGroupId,
        postId,
        uploadedBy,
        att.name,
        att.url,
        inferAttachmentMimeType(att),
        att.type,
        att.sizeBytes ?? 0,
      ]
    );
  }
}

async function syncClubFilesForPost(
  postId: string,
  clubId: string | null,
  uploadedBy: string,
  attachments: PostAttachment[]
): Promise<void> {
  await db.query(
    `DELETE FROM club_files WHERE post_id = $1 AND source = 'POST'`,
    [postId]
  );
  if (!clubId || !attachments || attachments.length === 0) {
    return;
  }
  for (const att of attachments) {
    await db.query(
      `INSERT INTO club_files (
         club_id, post_id, uploaded_by, source, visibility,
         file_name, file_url, mime_type, attachment_type, size_bytes
       ) VALUES ($1, $2, $3, 'POST', 'PUBLIC', $4, $5, $6, $7, $8)`,
      [
        clubId,
        postId,
        uploadedBy,
        att.name,
        att.url,
        inferAttachmentMimeType(att),
        att.type,
        att.sizeBytes ?? 0,
      ]
    );
  }
}

const createPostSchema = z.object({
  postType: z.enum(['GENERAL', 'ACADEMIC', 'CLUB_EVENT']).default('GENERAL'),
  clubId: z.string().uuid('clubId must be a valid UUID').nullable().optional(),
  classGroupId: z
    .string()
    .uuid('classGroupId must be a valid UUID')
    .nullable()
    .optional(),
  content: z
    .string({ required_error: 'Post content is required' })
    .trim()
    .min(1, 'Post content cannot be empty')
    .max(10000, 'Post content cannot exceed 10000 characters'),
  attachments: z.array(attachmentSchema).max(10).default([]),
});

const updatePostSchema = z.object({
  content: z.string().trim().min(1).max(10000).optional(),
  postType: z.enum(['GENERAL', 'ACADEMIC', 'CLUB_EVENT']).optional(),
  attachments: z.array(attachmentSchema).max(10).optional(),
});

const createCommentSchema = z.object({
  content: z
    .string({ required_error: 'Comment content is required' })
    .trim()
    .min(1, 'Comment content cannot be empty')
    .max(3000, 'Comment content cannot exceed 3000 characters'),
  parentCommentId: z
    .string()
    .uuid('parentCommentId must be a valid UUID')
    .nullable()
    .optional(),
});

const reactionSchema = z.object({
  reactionType: z.enum(['LIKE', 'HELPFUL', 'CELEBRATE']).default('LIKE'),
});

const listPostsQuerySchema = z.object({
  feedType: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['all', 'general', 'class_group', 'club']))
    .optional(),
  feed_type: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['all', 'general', 'class_group', 'club']))
    .optional(),
  targetId: z.string().uuid('targetId must be a valid UUID').optional(),
  target_id: z.string().uuid('target_id must be a valid UUID').optional(),
  classGroupId: z.string().uuid('classGroupId must be a valid UUID').optional(),
  class_group_id: z.string().uuid('class_group_id must be a valid UUID').optional(),
  clubId: z.string().uuid('clubId must be a valid UUID').optional(),
  club_id: z.string().uuid('club_id must be a valid UUID').optional(),
  authorId: z.string().uuid('authorId must be a valid UUID').optional(),
  author_id: z.string().uuid('author_id must be a valid UUID').optional(),
  postType: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(['GENERAL', 'ACADEMIC', 'CLUB_EVENT']))
    .optional(),
  post_type: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(['GENERAL', 'ACADEMIC', 'CLUB_EVENT']))
    .optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export interface RawPostRow {
  post_id: string;
  author_id: string;
  author_full_name: string;
  author_username: string;
  author_avatar_url: string | null;
  author_is_verified: boolean;
  author_department_name?: string | null;
  author_department_code?: string | null;
  club_id: string | null;
  class_group_id: string | null;
  post_type: PostType;
  content: string;
  attachments: PostAttachment[] | string | null;
  moderation_status: ModerationStatus;
  created_at: Date | string;
  updated_at: Date | string;
  likes_count: string | number;
  comments_count: string | number;
  has_liked: boolean;
  has_bookmarked?: boolean;
}

export function formatPostRow(row: RawPostRow) {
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
    isBookmarked: Boolean(row.has_bookmarked),
    stats: {
      likesCount: Number(row.likes_count ?? 0),
      commentsCount: Number(row.comments_count ?? 0),
      hasLiked: Boolean(row.has_liked),
      hasBookmarked: Boolean(row.has_bookmarked),
    },
    moderationStatus: row.moderation_status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

// GET /api/v1/posts
router.get(
  '/',
  authenticate,
  validate({ query: listPostsQuerySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        10
      );

      const feedType = (
        (req.query.feedType || req.query.feed_type || 'general') as string
      )
        .toLowerCase()
        .trim();
      const targetId = (req.query.targetId || req.query.target_id) as
        | string
        | undefined;
      const directClassGroupId = (req.query.classGroupId ||
        req.query.class_group_id) as string | undefined;
      const directClubId = (req.query.clubId || req.query.club_id) as
        | string
        | undefined;
      const authorId = (req.query.authorId || req.query.author_id) as
        | string
        | undefined;
      const postType = (
        (req.query.postType || req.query.post_type) as string | undefined
      )?.toUpperCase();
      const search = (req.query.search as string | undefined)?.trim();

      const conditions: string[] = [
        'p.is_deleted = FALSE',
        "p.moderation_status = 'APPROVED'",
      ];
      const params: unknown[] = [];

      if (feedType === 'class_group') {
        const groupId = targetId || directClassGroupId;
        if (!groupId) {
          throw new ValidationError(
            'targetId is required when feedType is class_group.',
            [{ field: 'targetId', issue: 'Class group UUID is required' }]
          );
        }
        params.push(groupId);
        conditions.push(`p.class_group_id = $${params.length}`);
      } else if (feedType === 'club') {
        const clubId = targetId || directClubId;
        if (!clubId) {
          throw new ValidationError(
            'targetId is required when feedType is club.',
            [{ field: 'targetId', issue: 'Club UUID is required' }]
          );
        }
        params.push(clubId);
        conditions.push(`p.club_id = $${params.length}`);
      } else if (feedType === 'all') {
        if (directClassGroupId) {
          params.push(directClassGroupId);
          conditions.push(`p.class_group_id = $${params.length}`);
        } else if (directClubId) {
          params.push(directClubId);
          conditions.push(`p.club_id = $${params.length}`);
        } else if (req.user!.role !== 'ADMIN') {
          params.push(userId);
          const uIdx = params.length;
          conditions.push(
            `(p.visibility = 'PUBLIC' OR p.author_id = $${uIdx} OR (p.class_group_id IS NOT NULL AND EXISTS (SELECT 1 FROM class_group_members cgm WHERE cgm.group_id = p.class_group_id AND cgm.user_id = $${uIdx})) OR (p.club_id IS NOT NULL AND EXISTS (SELECT 1 FROM club_members cm WHERE cm.club_id = p.club_id AND cm.user_id = $${uIdx} AND cm.status = 'ACTIVE')))`
          );
        }
      } else if (feedType === 'general') {
        if (directClassGroupId) {
          params.push(directClassGroupId);
          conditions.push(`p.class_group_id = $${params.length}`);
        } else if (directClubId) {
          params.push(directClubId);
          conditions.push(`p.club_id = $${params.length}`);
        } else {
          conditions.push(`p.visibility = 'PUBLIC'`);
        }
      } else {
        throw new ValidationError(
          'Invalid feedType. Must be all, general, class_group, or club.',
          [{ field: 'feedType', issue: 'Must be all, general, class_group, or club' }]
        );
      }

      if (authorId) {
        params.push(authorId);
        conditions.push(`p.author_id = $${params.length}`);
      }

      if (postType) {
        params.push(postType);
        conditions.push(`p.post_type = $${params.length}`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(p.content ILIKE $${params.length} OR p.attachments::text ILIKE $${params.length})`
        );
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM posts p ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const userIdIdx = params.length + 1;
      const limitIdx = params.length + 2;
      const offsetIdx = params.length + 3;

      const listRes = await db.query<RawPostRow>(
        `SELECT p.post_id, p.author_id,
                pr.full_name AS author_full_name,
                pr.username AS author_username,
                pr.avatar_url AS author_avatar_url,
                u.is_verified AS author_is_verified,
                d.name AS author_department_name,
                d.code AS author_department_code,
                p.club_id, p.class_group_id, p.post_type, p.content, p.attachments,
                p.moderation_status, p.created_at, p.updated_at,
                (SELECT COUNT(*)::text FROM post_reactions r WHERE r.post_id = p.post_id) AS likes_count,
                (SELECT COUNT(*)::text FROM post_comments c WHERE c.post_id = p.post_id AND c.is_deleted = FALSE AND c.is_quarantined = FALSE) AS comments_count,
                EXISTS (
                  SELECT 1 FROM post_reactions r2
                  WHERE r2.post_id = p.post_id AND r2.user_id = $${userIdIdx}
                ) AS has_liked,
                EXISTS (
                  SELECT 1 FROM post_bookmarks b
                  WHERE b.post_id = p.post_id AND b.user_id = $${userIdIdx}
                ) AS has_bookmarked
         FROM posts p
         INNER JOIN users u ON u.user_id = p.author_id
         INNER JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, userId, limit, offset]
      );

      const posts = listRes.rows.map(formatPostRow);
      return sendPaginated(res, posts, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/posts
router.post(
  '/',
  authenticate,
  requireCanWrite,
  validate({ body: createPostSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { postType, clubId, classGroupId, content, attachments } = req.body;

      if (clubId && classGroupId) {
        throw new ValidationError(
          'A post cannot belong to both a club and a class group.',
          [
            {
              field: 'clubId',
              issue: 'Provide either clubId or classGroupId, not both',
            },
          ]
        );
      }

      if (clubId) {
        const clubCheck = await db.query<{ club_id: string; status: string }>(
          'SELECT club_id, status FROM clubs WHERE club_id = $1',
          [clubId]
        );
        if (clubCheck.rowCount === 0) {
          throw new ValidationError('Specified club does not exist.', [
            { field: 'clubId', issue: 'Club not found' },
          ]);
        }
        if (clubCheck.rows[0].status !== 'ACTIVE') {
          throw new ConflictError('Cannot post in a suspended club.');
        }

        if (req.user!.role !== 'ADMIN') {
          const isManager = await canManageClub(
            clubId,
            userId,
            req.user!.role
          );
          if (!isManager) {
            throw new ForbiddenError(
              'Only the club leader or an administrator can create posts in this club.'
            );
          }
        }
      }

      if (classGroupId) {
        const groupCheck = await db.query<{
          group_id: string;
          status: string;
        }>('SELECT group_id, status FROM class_group WHERE group_id = $1', [
          classGroupId,
        ]);
        if (groupCheck.rowCount === 0) {
          throw new ValidationError('Specified class group does not exist.', [
            { field: 'classGroupId', issue: 'Class group not found' },
          ]);
        }
        if (groupCheck.rows[0].status !== 'ACTIVE') {
          throw new ConflictError('Cannot post in an archived class group.');
        }

        if (req.user!.role !== 'ADMIN') {
          const memberCheck = await db.query(
            `SELECT membership_id FROM class_group_members
             WHERE group_id = $1 AND user_id = $2`,
            [classGroupId, userId]
          );
          if (memberCheck.rowCount === 0) {
            throw new ForbiddenError(
              'You must be a member of this class group to post.'
            );
          }
        }
      }

      const visibility = classGroupId
        ? 'CLASS_GROUP'
        : clubId
          ? 'CLUB'
          : 'PUBLIC';

      const inserted = await db.query<{ post_id: string }>(
        `INSERT INTO posts (author_id, club_id, class_group_id, post_type, visibility, content, attachments, moderation_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'APPROVED')
         RETURNING post_id`,
        [
          userId,
          clubId ?? null,
          classGroupId ?? null,
          postType,
          visibility,
          content,
          JSON.stringify(attachments ?? []),
        ]
      );

      const postId = inserted.rows[0].post_id;

      if (classGroupId && attachments && attachments.length > 0) {
        await syncCourseGroupFilesForPost(
          postId,
          classGroupId,
          userId,
          attachments
        );
      }

      if (clubId && attachments && attachments.length > 0) {
        await syncClubFilesForPost(postId, clubId, userId, attachments);
      }

      await evaluateWatchlistText({
        content,
        targetType: 'POST',
        authorId: userId,
        authorRole: req.user!.role,
        postId,
      });

      const postRes = await db.query<RawPostRow>(
        `SELECT p.post_id, p.author_id,
                pr.full_name AS author_full_name,
                pr.username AS author_username,
                pr.avatar_url AS author_avatar_url,
                u.is_verified AS author_is_verified,
                d.name AS author_department_name,
                d.code AS author_department_code,
                p.club_id, p.class_group_id, p.post_type, p.content, p.attachments,
                p.moderation_status, p.created_at, p.updated_at,
                0 AS likes_count,
                0 AS comments_count,
                FALSE AS has_liked,
                FALSE AS has_bookmarked
         FROM posts p
         INNER JOIN users u ON u.user_id = p.author_id
         INNER JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         WHERE p.post_id = $1`,
        [postId]
      );

      return sendCreated(res, formatPostRow(postRes.rows[0]));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/posts/:postId
router.get(
  '/:postId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const userId = req.user!.userId;

      const moderationFilter =
        req.user!.role === 'ADMIN' ? '' : "AND p.moderation_status = 'APPROVED'";

      const postRes = await db.query<RawPostRow & { visibility: string }>(
        `SELECT p.post_id, p.author_id,
                pr.full_name AS author_full_name,
                pr.username AS author_username,
                pr.avatar_url AS author_avatar_url,
                u.is_verified AS author_is_verified,
                d.name AS author_department_name,
                d.code AS author_department_code,
                p.club_id, p.class_group_id, p.post_type, p.visibility, p.content, p.attachments,
                p.moderation_status, p.created_at, p.updated_at,
                (SELECT COUNT(*)::text FROM post_reactions r WHERE r.post_id = p.post_id) AS likes_count,
                (SELECT COUNT(*)::text FROM post_comments c WHERE c.post_id = p.post_id AND c.is_deleted = FALSE AND c.is_quarantined = FALSE) AS comments_count,
                EXISTS (
                  SELECT 1 FROM post_reactions r2
                  WHERE r2.post_id = p.post_id AND r2.user_id = $2
                ) AS has_liked,
                EXISTS (
                  SELECT 1 FROM post_bookmarks b
                  WHERE b.post_id = p.post_id AND b.user_id = $2
                ) AS has_bookmarked
         FROM posts p
         INNER JOIN users u ON u.user_id = p.author_id
         INNER JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         WHERE p.post_id = $1 AND p.is_deleted = FALSE ${moderationFilter}`,
        [postId, userId]
      );

      if (postRes.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      const row = postRes.rows[0];
      if (
        row.visibility !== 'PUBLIC' &&
        row.author_id !== userId &&
        req.user!.role !== 'ADMIN'
      ) {
        if (row.class_group_id) {
          const memberRes = await db.query(
            `SELECT membership_id FROM class_group_members
             WHERE group_id = $1 AND user_id = $2`,
            [row.class_group_id, userId]
          );
          if (memberRes.rowCount === 0) {
            throw new ForbiddenError(
              'You must be a member of this class group to view this post.'
            );
          }
        } else if (row.club_id) {
          const clubMemberRes = await db.query(
            `SELECT membership_id FROM club_members
             WHERE club_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
            [row.club_id, userId]
          );
          if (clubMemberRes.rowCount === 0) {
            throw new ForbiddenError(
              'You must be an active member of this club to view this post.'
            );
          }
        }
      }

      return sendSuccess(res, formatPostRow(row));
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/posts/:postId
router.patch(
  '/:postId',
  authenticate,
  requireCanWrite,
  validate({ body: updatePostSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const userId = req.user!.userId;

      const existing = await db.query<{
        post_id: string;
        author_id: string;
        club_id: string | null;
        class_group_id: string | null;
        content: string;
        post_type: PostType;
        attachments: any;
      }>(
        `SELECT post_id, author_id, club_id, class_group_id, content, post_type, attachments
         FROM posts
         WHERE post_id = $1 AND is_deleted = FALSE`,
        [postId]
      );

      if (existing.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      const curr = existing.rows[0];
      const canManageTargetClub = curr.club_id
        ? await canManageClub(curr.club_id, userId, req.user!.role)
        : false;
      if (
        curr.club_id
          ? !canManageTargetClub
          : curr.author_id !== userId && req.user!.role !== 'ADMIN'
      ) {
        throw new ForbiddenError(
          curr.club_id
            ? 'Only the club leader or an administrator can edit club posts.'
            : 'You can only edit your own posts.'
        );
      }

      const nextAttachments = req.body.attachments ?? curr.attachments ?? [];

      await db.query(
        `UPDATE posts
         SET content = $2,
             post_type = $3,
             attachments = $4::jsonb,
             updated_at = CURRENT_TIMESTAMP
         WHERE post_id = $1`,
        [
          postId,
          req.body.content ?? curr.content,
          req.body.postType ?? curr.post_type,
          JSON.stringify(nextAttachments),
        ]
      );

      if (req.body.attachments !== undefined) {
        await syncCourseGroupFilesForPost(
          postId,
          curr.class_group_id,
          curr.author_id,
          Array.isArray(nextAttachments) ? nextAttachments : []
        );
        await syncClubFilesForPost(
          postId,
          curr.club_id,
          userId,
          Array.isArray(nextAttachments) ? nextAttachments : []
        );
      }

      if (req.body.content !== undefined && req.body.content !== curr.content) {
        await evaluateWatchlistText({
          content: req.body.content,
          targetType: 'POST',
          authorId: curr.author_id,
          authorRole: req.user!.role,
          postId,
        });
      }

      const updated = await db.query<RawPostRow>(
        `SELECT p.post_id, p.author_id,
                pr.full_name AS author_full_name,
                pr.username AS author_username,
                pr.avatar_url AS author_avatar_url,
                u.is_verified AS author_is_verified,
                d.name AS author_department_name,
                d.code AS author_department_code,
                p.club_id, p.class_group_id, p.post_type, p.content, p.attachments,
                p.moderation_status, p.created_at, p.updated_at,
                (SELECT COUNT(*)::text FROM post_reactions r WHERE r.post_id = p.post_id) AS likes_count,
                (SELECT COUNT(*)::text FROM post_comments c WHERE c.post_id = p.post_id AND c.is_deleted = FALSE AND c.is_quarantined = FALSE) AS comments_count,
                EXISTS (
                  SELECT 1 FROM post_reactions r2
                  WHERE r2.post_id = p.post_id AND r2.user_id = $2
                ) AS has_liked,
                EXISTS (
                  SELECT 1 FROM post_bookmarks b
                  WHERE b.post_id = p.post_id AND b.user_id = $2
                ) AS has_bookmarked
         FROM posts p
         INNER JOIN users u ON u.user_id = p.author_id
         INNER JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         WHERE p.post_id = $1`,
        [postId, userId]
      );

      return sendSuccess(res, formatPostRow(updated.rows[0]));
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/posts/:postId
router.delete(
  '/:postId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const userId = req.user!.userId;

      const existing = await db.query<{
        post_id: string;
        author_id: string;
        club_id: string | null;
      }>(
        'SELECT post_id, author_id, club_id FROM posts WHERE post_id = $1 AND is_deleted = FALSE',
        [postId]
      );

      if (existing.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      const targetClubId = existing.rows[0].club_id;
      const isAuthor = existing.rows[0].author_id === userId;
      const isAdmin = req.user!.role === 'ADMIN';
      const isClubManager = targetClubId
        ? await canManageClub(targetClubId, userId, req.user!.role)
        : false;

      if (targetClubId) {
        if (!isClubManager) {
          throw new ForbiddenError(
            'Only the club leader or an administrator can delete club posts.'
          );
        }
        await db.query(
          `UPDATE posts
           SET is_deleted = TRUE,
               deleted_at = CURRENT_TIMESTAMP,
               deleted_by = $2,
               deletion_reason = 'Deleted by club administrator',
               updated_at = CURRENT_TIMESTAMP
           WHERE post_id = $1`,
          [postId, userId]
        );

        await db.runAsSystem(() =>
          db.query('DELETE FROM post_bookmarks WHERE post_id = $1', [postId])
        );

        return sendSuccess(
          res,
          { postId, deleted: true },
          200,
          'Post deleted successfully.'
        );
      }

      if (!isAuthor && !isAdmin) {
        throw new ForbiddenError('You can only delete your own posts.');
      }

      if (!isAuthor && isAdmin) {
        const rawReportId = (req.body?.reportId || req.query?.reportId) as
          | string
          | undefined;
        let resolvedReport: { report_id: string; reason: string } | null = null;

        if (rawReportId) {
          const repCheck = await db.query<{
            report_id: string;
            post_id: string;
            reason: string;
          }>(
            `SELECT report_id, post_id, reason
             FROM post_reports
             WHERE report_id = $1`,
            [rawReportId]
          );
          if (repCheck.rowCount === 0 || repCheck.rows[0].post_id !== postId) {
            throw new ForbiddenError(
              'A valid report for this post is required before an admin can delete it.',
              'REPORT_REQUIRED'
            );
          }
          resolvedReport = {
            report_id: repCheck.rows[0].report_id,
            reason: repCheck.rows[0].reason,
          };
        } else {
          const repCheck = await db.query<{ report_id: string; reason: string }>(
            `SELECT report_id, reason
             FROM post_reports
             WHERE post_id = $1 AND status = 'PENDING'
             ORDER BY reported_at DESC
             LIMIT 1`,
            [postId]
          );
          if (repCheck.rowCount === 0) {
            throw new ForbiddenError(
              'Admins must submit a report with a reason before deleting another user\'s post.',
              'REPORT_REQUIRED'
            );
          }
          resolvedReport = repCheck.rows[0];
        }

        const deletionReason =
          (typeof req.body?.reason === 'string' && req.body.reason.trim()) ||
          resolvedReport.reason ||
          'Deleted by administrator after report';

        await db.withTransaction(async (tx) => {
          await tx.query(
            `UPDATE posts
             SET is_deleted = TRUE,
                 moderation_status = 'REJECTED',
                 deleted_at = CURRENT_TIMESTAMP,
                 deleted_by = $2,
                 deletion_reason = $3,
                 updated_at = CURRENT_TIMESTAMP
             WHERE post_id = $1`,
            [postId, userId, deletionReason]
          );

          await tx.query(
            `UPDATE post_reports
             SET status = 'RESOLVED',
                 reviewed_by = $2,
                 review_note = $3,
                 reviewed_at = CURRENT_TIMESTAMP
             WHERE post_id = $1 AND status = 'PENDING'`,
            [postId, userId, deletionReason]
          );

          await tx.query(
            `INSERT INTO post_moderation_actions (post_id, admin_id, action_type, reason)
             VALUES ($1, $2, 'DELETE_POST', $3)`,
            [postId, userId, deletionReason]
          );

          await tx.query(
            `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
             VALUES ($1, 'MODERATION_DELETE_POST', 'POST', $2, $3)`,
            [
              userId,
              postId,
              JSON.stringify({
                reportId: resolvedReport!.report_id,
                reason: deletionReason,
              }),
            ]
          );
        });

        await db.runAsSystem(() =>
          db.query('DELETE FROM post_bookmarks WHERE post_id = $1', [postId])
        );

        return sendSuccess(
          res,
          { postId, deleted: true, reportId: resolvedReport.report_id },
          200,
          'Post deleted successfully.'
        );
      }

      await db.query(
        `UPDATE posts
         SET is_deleted = TRUE,
             deleted_at = CURRENT_TIMESTAMP,
             deleted_by = $2,
             deletion_reason = 'Deleted by author',
             updated_at = CURRENT_TIMESTAMP
         WHERE post_id = $1`,
        [postId, userId]
      );

      await db.runAsSystem(() =>
        db.query('DELETE FROM post_bookmarks WHERE post_id = $1', [postId])
      );

      return sendSuccess(
        res,
        { postId, deleted: true },
        200,
        'Post deleted successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/posts/:postId/comments
router.get(
  '/:postId/comments',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;

      const moderationFilter =
        req.user!.role === 'ADMIN' ? '' : "AND moderation_status = 'APPROVED'";
      const postCheck = await db.query(
        `SELECT post_id FROM posts WHERE post_id = $1 AND is_deleted = FALSE ${moderationFilter}`,
        [postId]
      );
      if (postCheck.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      const quarantineFilter =
        req.user!.role === 'ADMIN' ? '' : 'AND c.is_quarantined = FALSE';

      const listRes = await db.query<{
        comment_id: string;
        post_id: string;
        parent_comment_id: string | null;
        author_id: string;
        content: string;
        created_at: Date | string;
        updated_at: Date | string;
        full_name: string;
        username: string;
        avatar_url: string | null;
        department_code: string | null;
        is_verified: boolean;
      }>(
        `SELECT c.comment_id, c.post_id, c.parent_comment_id, c.author_id, c.content, c.created_at, c.updated_at,
                pr.full_name, pr.username, pr.avatar_url,
                d.code AS department_code,
                u.is_verified
         FROM post_comments c
         INNER JOIN users u ON u.user_id = c.author_id
         INNER JOIN profiles pr ON pr.user_id = c.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         WHERE c.post_id = $1 AND c.is_deleted = FALSE ${quarantineFilter}
         ORDER BY c.created_at ASC`,
        [postId]
      );

      const comments = listRes.rows.map((c) => ({
        commentId: c.comment_id,
        postId: c.post_id,
        parentCommentId: c.parent_comment_id ?? null,
        author: {
          userId: c.author_id,
          fullName: c.full_name,
          username: c.username,
          avatarUrl: c.avatar_url,
          departmentCode: c.department_code,
          isVerified: Boolean(c.is_verified),
        },
        content: c.content,
        createdAt: new Date(c.created_at).toISOString(),
        updatedAt: new Date(c.updated_at).toISOString(),
      }));

      return sendSuccess(res, comments);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/posts/:postId/comments
router.post(
  '/:postId/comments',
  authenticate,
  requireCanWrite,
  validate({ body: createCommentSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const userId = req.user!.userId;
      const { content, parentCommentId } = req.body;

      const moderationFilter =
        req.user!.role === 'ADMIN' ? '' : "AND moderation_status = 'APPROVED'";
      const postRes = await db.query<{
        post_id: string;
        author_id: string;
      }>(
        `SELECT post_id, author_id FROM posts WHERE post_id = $1 AND is_deleted = FALSE ${moderationFilter}`,
        [postId]
      );
      if (postRes.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      let parentCommentAuthorId: string | null = null;
      if (parentCommentId) {
        const parentRes = await db.query<{
          comment_id: string;
          author_id: string;
        }>(
          `SELECT comment_id, author_id
           FROM post_comments
           WHERE comment_id = $1 AND post_id = $2 AND is_deleted = FALSE`,
          [parentCommentId, postId]
        );
        if (parentRes.rowCount === 0) {
          throw new NotFoundError('Parent comment not found.');
        }
        parentCommentAuthorId = parentRes.rows[0].author_id;
      }

      const inserted = await db.query<{
        comment_id: string;
        post_id: string;
        parent_comment_id: string | null;
        author_id: string;
        content: string;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `INSERT INTO post_comments (post_id, author_id, parent_comment_id, content)
         VALUES ($1, $2, $3, $4)
         RETURNING comment_id, post_id, parent_comment_id, author_id, content, created_at, updated_at`,
        [postId, userId, parentCommentId ?? null, content]
      );

      const c = inserted.rows[0];

      const watchRes = await evaluateWatchlistText({
        content,
        targetType: 'COMMENT',
        authorId: userId,
        authorRole: req.user!.role,
        postId,
        commentId: c.comment_id,
      });

      const authorRes = await db.query<{
        full_name: string;
        username: string;
        avatar_url: string | null;
        department_code: string | null;
        is_verified: boolean;
      }>(
        `SELECT p.full_name, p.username, p.avatar_url, d.code AS department_code, u.is_verified
         FROM profiles p
         INNER JOIN users u ON u.user_id = p.user_id
         LEFT JOIN departments d ON d.department_id = p.department_id
         WHERE p.user_id = $1`,
        [userId]
      );
      const author = authorRes.rows[0];

      if (!watchRes.quarantined) {
        if (parentCommentAuthorId && parentCommentAuthorId !== userId) {
          await notificationsService.createNotification({
            userId: parentCommentAuthorId,
            type: 'THREAD_REPLY',
            title: 'New Reply to Your Comment',
            message: `${author.full_name} replied to your comment: "${content.slice(0, 80)}"`,
            referenceType: 'POST',
            referenceId: postId,
          });
        }

        const postAuthorId = postRes.rows[0].author_id;
        if (postAuthorId !== userId && postAuthorId !== parentCommentAuthorId) {
          await notificationsService.createNotification({
            userId: postAuthorId,
            type: 'THREAD_REPLY',
            title: 'New Reply on Your Post',
            message: `${author.full_name} commented on your post: "${content.slice(0, 80)}"`,
            referenceType: 'POST',
            referenceId: postId,
          });
        }
      }

      return sendCreated(res, {
        commentId: c.comment_id,
        postId: c.post_id,
        parentCommentId: c.parent_comment_id ?? null,
        author: {
          userId,
          fullName: author.full_name,
          username: author.username,
          avatarUrl: author.avatar_url,
          departmentCode: author.department_code,
          isVerified: Boolean(author.is_verified),
        },
        content: c.content,
        createdAt: new Date(c.created_at).toISOString(),
        updatedAt: new Date(c.updated_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/posts/:postId/comments/:commentId
router.delete(
  '/:postId/comments/:commentId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId, commentId } = req.params;
      const userId = req.user!.userId;

      const commentRes = await db.query<{
        comment_id: string;
        author_id: string;
        post_author_id: string;
      }>(
        `SELECT c.comment_id, c.author_id, p.author_id AS post_author_id
         FROM post_comments c
         INNER JOIN posts p ON p.post_id = c.post_id
         WHERE c.comment_id = $1 AND c.post_id = $2 AND c.is_deleted = FALSE`,
        [commentId, postId]
      );

      if (commentRes.rowCount === 0) {
        throw new NotFoundError('Comment not found.');
      }

      const row = commentRes.rows[0];
      if (
        row.author_id !== userId &&
        row.post_author_id !== userId &&
        req.user!.role !== 'ADMIN'
      ) {
        throw new ForbiddenError(
          'You do not have permission to delete this comment.'
        );
      }

      await db.query(
        'UPDATE post_comments SET is_deleted = TRUE, updated_at = CURRENT_TIMESTAMP WHERE comment_id = $1',
        [commentId]
      );

      return sendSuccess(
        res,
        { commentId, postId, deleted: true },
        200,
        'Comment deleted.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/posts/:postId/reactions
router.post(
  '/:postId/reactions',
  authenticate,
  validate({ body: reactionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { postId } = req.params;
      const userId = req.user!.userId;
      const { reactionType } = req.body;

      const moderationFilter =
        req.user!.role === 'ADMIN' ? '' : "AND moderation_status = 'APPROVED'";
      const postCheck = await db.query(
        `SELECT post_id FROM posts WHERE post_id = $1 AND is_deleted = FALSE ${moderationFilter}`,
        [postId]
      );
      if (postCheck.rowCount === 0) {
        throw new NotFoundError('Post not found.');
      }

      const existing = await db.query<{
        reaction_id: string;
        reaction_type: string;
      }>(
        'SELECT reaction_id, reaction_type FROM post_reactions WHERE post_id = $1 AND user_id = $2',
        [postId, userId]
      );

      let hasLiked = false;
      if (existing.rowCount > 0) {
        if (existing.rows[0].reaction_type === reactionType) {
          // Toggle off if same reaction clicked again
          await db.query(
            'DELETE FROM post_reactions WHERE reaction_id = $1',
            [existing.rows[0].reaction_id]
          );
          hasLiked = false;
        } else {
          await db.query(
            'UPDATE post_reactions SET reaction_type = $2 WHERE reaction_id = $1',
            [existing.rows[0].reaction_id, reactionType]
          );
          hasLiked = true;
        }
      } else {
        await db.query(
          `INSERT INTO post_reactions (post_id, user_id, reaction_type)
           VALUES ($1, $2, $3)`,
          [postId, userId, reactionType]
        );
        hasLiked = true;
      }

      const countRes = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM post_reactions WHERE post_id = $1',
        [postId]
      );
      const likesCount = Number(countRes.rows[0]?.count ?? 0);

      return sendSuccess(res, {
        postId,
        reactionType,
        hasLiked,
        likesCount,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

