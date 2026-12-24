import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { authenticate } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { parsePaginationParams, sendPaginated, sendSuccess } from '../../utils/response.js';
import { UserRole } from '../../../../shared/types/index.js';
import { formatPostRow, RawPostRow } from '../posts/posts.routes.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { safeHttpUrlSchema } from '../../utils/url.js';

const router = Router();

const MAJOR_CHANGE_COOLDOWN_DAYS = 30;
const MAJOR_CHANGE_COOLDOWN_MS = MAJOR_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

function computeMajorCooldown(majorUpdatedAt: Date | string | null | undefined) {
  if (!majorUpdatedAt) {
    return {
      majorUpdatedAt: null as string | null,
      nextMajorChangeAt: null as string | null,
      canChangeMajor: true,
    };
  }
  const lastChanged = new Date(majorUpdatedAt);
  const nextAllowed = new Date(lastChanged.getTime() + MAJOR_CHANGE_COOLDOWN_MS);
  const canChange = Date.now() >= nextAllowed.getTime();
  return {
    majorUpdatedAt: lastChanged.toISOString(),
    nextMajorChangeAt: canChange ? null : nextAllowed.toISOString(),
    canChangeMajor: canChange,
  };
}

const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(150, 'Full name cannot exceed 150 characters')
    .optional(),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(50, 'Username cannot exceed 50 characters')
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      'Username can only contain letters, numbers, underscores, dots, and hyphens'
    )
    .optional(),
  bio: z
    .string()
    .max(1000, 'Bio cannot exceed 1000 characters')
    .nullable()
    .optional(),
  avatarUrl: safeHttpUrlSchema('Avatar URL must be a valid HTTP or HTTPS URL', 500)
    .nullable()
    .optional(),
  departmentId: z
    .string()
    .uuid('Department ID must be a valid UUID')
    .nullable()
    .optional(),
  academicYear: z.number().int().min(1).max(7).nullable().optional(),
});

async function getFormattedProfile(targetUserId: string, viewerUserId: string) {
  const res = await db.query<{
    user_id: string;
    university_email: string;
    role: UserRole;
    is_verified: boolean;
    user_created_at: Date | string;
    full_name: string;
    username: string;
    student_id: string | null;
    avatar_url: string | null;
    bio: string | null;
    academic_year: number | null;
    department_id: string | null;
    major_updated_at: Date | string | null;
    profile_created_at: Date | string;
    profile_updated_at: Date | string;
    department_name: string | null;
    department_code: string | null;
    posts_count: string;
    followers_count: string;
    following_count: string;
    is_following: boolean;
  }>(
    `SELECT u.user_id, u.university_email, u.role, u.is_verified,
            u.created_at AS user_created_at,
            p.full_name, p.username, p.student_id, p.avatar_url, p.bio,
            p.academic_year, p.department_id, p.major_updated_at,
            p.created_at AS profile_created_at,
            p.updated_at AS profile_updated_at,
            d.name AS department_name,
            d.code AS department_code,
            (SELECT COUNT(*)::text
             FROM posts po
             WHERE po.author_id = u.user_id AND po.is_deleted = FALSE AND po.moderation_status = 'APPROVED') AS posts_count,
            (SELECT COUNT(*)::text FROM user_followers uf1 WHERE uf1.following_id = u.user_id) AS followers_count,
            (SELECT COUNT(*)::text FROM user_followers uf2 WHERE uf2.follower_id = u.user_id) AS following_count,
            EXISTS (
              SELECT 1 FROM user_followers uf3
              WHERE uf3.follower_id = $2 AND uf3.following_id = u.user_id
            ) AS is_following
     FROM users u
     INNER JOIN profiles p ON p.user_id = u.user_id
     LEFT JOIN departments d ON d.department_id = p.department_id
     WHERE u.user_id = $1`,
    [targetUserId, viewerUserId]
  );

  if (res.rowCount === 0) {
    return null;
  }

  const clubsRes = await db.query<{
    club_id: string;
    name: string;
    category: string;
    member_role: string;
  }>(
    `SELECT c.club_id, c.name, c.category, m.member_role
     FROM club_members m
     INNER JOIN clubs c ON c.club_id = m.club_id
     WHERE m.user_id = $1 AND m.status = 'ACTIVE' AND c.status = 'ACTIVE'
     ORDER BY c.name ASC`,
    [targetUserId]
  );

  const r = res.rows[0];
  const majorCooldown = computeMajorCooldown(r.major_updated_at);
  return {
    userId: r.user_id,
    universityEmail: r.university_email,
    fullName: r.full_name,
    username: r.username,
    studentId: r.student_id,
    avatarUrl: r.avatar_url,
    bio: r.bio,
    academicYear: r.academic_year,
    role: r.role,
    departmentId: r.department_id,
    departmentCode: r.department_code,
    department: r.department_id
      ? {
          departmentId: r.department_id,
          name: r.department_name!,
          code: r.department_code!,
        }
      : null,
    majorUpdatedAt: majorCooldown.majorUpdatedAt,
    nextMajorChangeAt: majorCooldown.nextMajorChangeAt,
    canChangeMajor: majorCooldown.canChangeMajor,
    clubs: clubsRes.rows.map((c) => ({
      id: c.club_id,
      clubId: c.club_id,
      name: c.name,
      category: c.category,
      memberRole: c.member_role,
    })),
    isVerified: r.is_verified,
    stats: {
      postsCount: Number(r.posts_count ?? 0),
      followersCount: Number(r.followers_count ?? 0),
      followingCount: Number(r.following_count ?? 0),
    },
    isFollowing: Boolean(r.is_following),
    isSelf: r.user_id === viewerUserId,
    joinedAt: new Date(r.user_created_at).toISOString(),
    createdAt: new Date(r.profile_created_at).toISOString(),
    updatedAt: new Date(r.profile_updated_at).toISOString(),
  };
}

// GET /api/v1/profiles/search?q=...&limit=...
router.get(
  '/search',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = String(req.query.q || '').trim();
      const rawLimit = Number(req.query.limit || 8);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(Math.floor(rawLimit), 1), 25)
        : 8;

      if (!q) {
        return sendSuccess(res, []);
      }

      const pattern = `%${q}%`;
      const prefixPattern = `${q}%`;

      const searchRes = await db.query<{
        user_id: string;
        full_name: string;
        username: string;
        university_email: string;
        avatar_url: string | null;
        academic_year: number | null;
        role: UserRole;
        is_verified: boolean;
        department_id: string | null;
        department_name: string | null;
        department_code: string | null;
        posts_count: string;
        followers_count: string;
      }>(
        `SELECT u.user_id, u.university_email, u.role, u.is_verified,
                p.full_name, p.username, p.avatar_url, p.academic_year, p.department_id,
                d.name AS department_name, d.code AS department_code,
                (SELECT COUNT(*)::text
                 FROM posts po
                 WHERE po.author_id = u.user_id AND po.is_deleted = FALSE AND po.moderation_status = 'APPROVED') AS posts_count,
                (SELECT COUNT(*)::text FROM user_followers uf WHERE uf.following_id = u.user_id) AS followers_count
         FROM users u
         INNER JOIN profiles p ON p.user_id = u.user_id
         LEFT JOIN departments d ON d.department_id = p.department_id
         WHERE u.is_active = TRUE
           AND (
             p.full_name ILIKE $1
             OR p.username ILIKE $1
             OR u.university_email ILIKE $1
             OR COALESCE(d.name, '') ILIKE $1
           )
         ORDER BY
           CASE
             WHEN p.full_name ILIKE $2 OR p.username ILIKE $2 THEN 0
             ELSE 1
           END,
           p.full_name ASC
         LIMIT $3`,
        [pattern, prefixPattern, limit]
      );

      const results = searchRes.rows.map((r) => ({
        userId: r.user_id,
        fullName: r.full_name,
        username: r.username,
        universityEmail: r.university_email,
        avatarUrl: r.avatar_url,
        academicYear: r.academic_year,
        role: r.role,
        isVerified: r.is_verified,
        departmentCode: r.department_code,
        department: r.department_id
          ? {
              departmentId: r.department_id,
              name: r.department_name!,
              code: r.department_code!,
            }
          : null,
        postsCount: Number(r.posts_count ?? 0),
        followersCount: Number(r.followers_count ?? 0),
      }));

      return sendSuccess(res, results);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/profiles/me
router.get(
  '/me',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await getFormattedProfile(
        req.user!.userId,
        req.user!.userId
      );
      if (!profile) {
        throw new NotFoundError('Profile not found.');
      }
      return sendSuccess(res, profile);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/profiles/me
router.patch(
  '/me',
  authenticate,
  validate({ body: updateProfileSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const {
        fullName,
        username,
        bio,
        avatarUrl,
        departmentId,
        academicYear,
      } = req.body;

      const currentRes = await db.query<{
        full_name: string;
        username: string;
        bio: string | null;
        avatar_url: string | null;
        department_id: string | null;
        academic_year: number | null;
        major_updated_at: Date | string | null;
      }>(
        `SELECT full_name, username, bio, avatar_url, department_id, academic_year, major_updated_at
         FROM profiles
         WHERE user_id = $1`,
        [userId]
      );

      if (currentRes.rowCount === 0) {
        throw new NotFoundError('Profile not found.');
      }
      const current = currentRes.rows[0];

      const isChangingMajor =
        departmentId !== undefined && departmentId !== current.department_id;

      if (isChangingMajor && current.major_updated_at) {
        const lastChanged = new Date(current.major_updated_at);
        const nextAllowed = new Date(
          lastChanged.getTime() + MAJOR_CHANGE_COOLDOWN_MS
        );
        if (Date.now() < nextAllowed.getTime()) {
          const formattedDate = nextAllowed.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          });
          throw new ForbiddenError(
            `You can only change your major once every ${MAJOR_CHANGE_COOLDOWN_DAYS} days. You can change your major again on ${formattedDate}.`,
            'MAJOR_CHANGE_COOLDOWN'
          );
        }
      }

      if (
        username !== undefined &&
        username.toLowerCase() !== current.username.toLowerCase()
      ) {
        const dupUser = await db.query(
          'SELECT user_id FROM profiles WHERE LOWER(username) = LOWER($1) AND user_id != $2',
          [username, userId]
        );
        if (dupUser.rowCount > 0) {
          throw new ConflictError('Username is already taken.', [
            { field: 'username', issue: 'Username is already in use' },
          ]);
        }
      }

      if (departmentId) {
        const deptRes = await db.query(
          'SELECT department_id FROM departments WHERE department_id = $1',
          [departmentId]
        );
        if (deptRes.rowCount === 0) {
          throw new ValidationError('Selected department does not exist.', [
            { field: 'departmentId', issue: 'Department ID not found' },
          ]);
        }
      }

      await db.query(
        `UPDATE profiles
         SET full_name = $2,
             username = $3,
             bio = $4,
             avatar_url = $5,
             department_id = $6,
             academic_year = $7,
             major_updated_at = CASE WHEN $8::boolean THEN CURRENT_TIMESTAMP ELSE major_updated_at END,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1`,
        [
          userId,
          fullName !== undefined ? fullName : current.full_name,
          username !== undefined ? username : current.username,
          bio !== undefined ? bio : current.bio,
          avatarUrl !== undefined ? avatarUrl : current.avatar_url,
          departmentId !== undefined ? departmentId : current.department_id,
          academicYear !== undefined ? academicYear : current.academic_year,
          isChangingMajor,
        ]
      );

      const updatedProfile = await getFormattedProfile(userId, userId);
      return sendSuccess(res, updatedProfile);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/profiles/:userId/posts
router.get(
  '/:userId/posts',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetUserId = req.params.userId;
      const viewerUserId = req.user!.userId;
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        20
      );

      const userExists = await db.query(
        'SELECT user_id FROM users WHERE user_id = $1',
        [targetUserId]
      );
      if (userExists.rowCount === 0) {
        throw new NotFoundError('Student profile not found.');
      }

      const conditions: string[] = [
        'p.author_id = $1',
        'p.is_deleted = FALSE',
        "p.moderation_status = 'APPROVED'",
      ];
      const params: unknown[] = [targetUserId];

      if (targetUserId !== viewerUserId && req.user!.role !== 'ADMIN') {
        params.push(viewerUserId);
        const vIdx = params.length;
        conditions.push(
          `(p.visibility = 'PUBLIC' OR (p.class_group_id IS NOT NULL AND EXISTS (SELECT 1 FROM class_group_members cgm WHERE cgm.group_id = p.class_group_id AND cgm.user_id = $${vIdx})) OR (p.club_id IS NOT NULL AND EXISTS (SELECT 1 FROM club_members cm WHERE cm.club_id = p.club_id AND cm.user_id = $${vIdx} AND cm.status = 'ACTIVE')))`
        );
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;
      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM posts p ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const viewerIdx = params.length + 1;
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
                  WHERE r2.post_id = p.post_id AND r2.user_id = $${viewerIdx}
                ) AS has_liked,
                EXISTS (
                  SELECT 1 FROM post_bookmarks b
                  WHERE b.post_id = p.post_id AND b.user_id = $${viewerIdx}
                ) AS has_bookmarked
         FROM posts p
         INNER JOIN users u ON u.user_id = p.author_id
         INNER JOIN profiles pr ON pr.user_id = p.author_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
         ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, viewerUserId, limit, offset]
      );

      return sendPaginated(
        res,
        listRes.rows.map(formatPostRow),
        page,
        limit,
        totalCount
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/profiles/:userId/follow
router.post(
  '/:userId/follow',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetUserId = req.params.userId;
      const followerId = req.user!.userId;

      if (targetUserId === followerId) {
        throw new BadRequestError('You cannot follow your own profile.');
      }

      const targetCheck = await db.query<{ user_id: string }>(
        'SELECT user_id FROM users WHERE user_id = $1 AND is_active = TRUE',
        [targetUserId]
      );
      if (targetCheck.rowCount === 0) {
        throw new NotFoundError('Student profile not found.');
      }

      const inserted = await db.query<{ follower_id: string }>(
        `INSERT INTO user_followers (follower_id, following_id)
         VALUES ($1, $2)
         ON CONFLICT (follower_id, following_id) DO NOTHING
         RETURNING follower_id`,
        [followerId, targetUserId]
      );

      if (inserted.rowCount > 0) {
        const actorRes = await db.query<{ full_name: string }>(
          'SELECT full_name FROM profiles WHERE user_id = $1',
          [followerId]
        );
        const actorName = actorRes.rows[0]?.full_name || 'A student';
        await db.runAsSystem(() =>
          notificationsService.createNotification({
            userId: targetUserId,
            type: 'NEW_FOLLOWER',
            title: 'New Follower',
            message: `${actorName} started following you on Almaarefa Network.`,
            referenceType: 'PROFILE',
            referenceId: followerId,
          })
        );
      }

      const counts = await db.query<{
        followers_count: string;
        following_count: string;
      }>(
        `SELECT
           (SELECT COUNT(*)::text FROM user_followers WHERE following_id = $1) AS followers_count,
           (SELECT COUNT(*)::text FROM user_followers WHERE follower_id = $1) AS following_count`,
        [targetUserId]
      );

      return sendSuccess(
        res,
        {
          userId: targetUserId,
          isFollowing: true,
          followersCount: Number(counts.rows[0]?.followers_count ?? 0),
          followingCount: Number(counts.rows[0]?.following_count ?? 0),
        },
        200,
        'Followed user.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/profiles/:userId/follow
router.delete(
  '/:userId/follow',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetUserId = req.params.userId;
      const followerId = req.user!.userId;

      const targetCheck = await db.query<{ user_id: string }>(
        'SELECT user_id FROM users WHERE user_id = $1',
        [targetUserId]
      );
      if (targetCheck.rowCount === 0) {
        throw new NotFoundError('Student profile not found.');
      }

      await db.query(
        `DELETE FROM user_followers
         WHERE follower_id = $1 AND following_id = $2`,
        [followerId, targetUserId]
      );

      const counts = await db.query<{
        followers_count: string;
        following_count: string;
      }>(
        `SELECT
           (SELECT COUNT(*)::text FROM user_followers WHERE following_id = $1) AS followers_count,
           (SELECT COUNT(*)::text FROM user_followers WHERE follower_id = $1) AS following_count`,
        [targetUserId]
      );

      return sendSuccess(
        res,
        {
          userId: targetUserId,
          isFollowing: false,
          followersCount: Number(counts.rows[0]?.followers_count ?? 0),
          followingCount: Number(counts.rows[0]?.following_count ?? 0),
        },
        200,
        'Unfollowed user.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/profiles/:userId
router.get(
  '/:userId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const profile = await getFormattedProfile(userId, req.user!.userId);
      if (!profile) {
        throw new NotFoundError('Student profile not found.');
      }
      return sendSuccess(res, profile);
    } catch (err) {
      next(err);
    }
  }
);

export default router;

