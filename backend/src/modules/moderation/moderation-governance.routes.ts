import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../utils/errors.js';
import {
  parsePaginationParams,
  sendCreated,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import {
  flushSystemLogs,
  pruneSystemEventLogs,
} from './system-logger.service.js';

export const adminGovernanceRouter = Router();

// GET /api/v1/admin/audit-logs
adminGovernanceRouter.get(
  '/audit-logs',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        30,
        200
      );
      const actionType = (req.query.actionType as string | undefined)
        ?.trim()
        .toUpperCase();
      const targetType = (req.query.targetType as string | undefined)
        ?.trim()
        .toUpperCase();
      const search = (req.query.search as string | undefined)?.trim();

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (actionType && actionType !== 'ALL') {
        if (actionType.endsWith('*')) {
          params.push(`${actionType.slice(0, -1)}%`);
          conditions.push(`l.action_type ILIKE $${params.length}`);
        } else {
          params.push(actionType);
          conditions.push(`l.action_type = $${params.length}`);
        }
      }

      if (targetType && targetType !== 'ALL') {
        params.push(targetType);
        conditions.push(`l.target_type = $${params.length}`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(l.action_type ILIKE $${params.length} OR l.target_type ILIKE $${params.length} OR COALESCE(l.action_details, '') ILIKE $${params.length} OR COALESCE(p.full_name, '') ILIKE $${params.length})`
        );
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM admin_audit_logs l
         LEFT JOIN profiles p ON p.user_id = l.admin_id
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        log_id: string;
        admin_id: string;
        admin_name: string | null;
        admin_username: string | null;
        action_type: string;
        target_type: string;
        target_id: string | null;
        action_details: string | null;
        created_at: Date | string;
      }>(
        `SELECT l.log_id, l.admin_id, p.full_name AS admin_name,
                p.username AS admin_username,
                l.action_type, l.target_type, l.target_id, l.action_details, l.created_at
         FROM admin_audit_logs l
         LEFT JOIN profiles p ON p.user_id = l.admin_id
         ${whereSql}
         ORDER BY l.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const logs = listRes.rows.map((l) => ({
        logId: l.log_id,
        adminId: l.admin_id,
        adminName: l.admin_name,
        adminUsername: l.admin_username,
        actionType: l.action_type,
        targetType: l.target_type,
        targetId: l.target_id,
        actionDetails: l.action_details,
        createdAt: new Date(l.created_at).toISOString(),
      }));

      return sendPaginated(res, logs, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// Helper for Analytics & Logs date-window parsing
function parseAnalyticsDateRange(
  rawRange: unknown,
  defaultRange: '7d' | '30d' | '90d' | 'all' = '30d'
): {
  range: '7d' | '30d' | '90d' | 'all';
  days: number | null;
  cutoffIso: string | null;
} {
  const normalized = String(rawRange || defaultRange)
    .trim()
    .toLowerCase();
  if (normalized === '7d') {
    return {
      range: '7d',
      days: 7,
      cutoffIso: new Date(Date.now() - 7 * 86400000).toISOString(),
    };
  }
  if (normalized === '90d') {
    return {
      range: '90d',
      days: 90,
      cutoffIso: new Date(Date.now() - 90 * 86400000).toISOString(),
    };
  }
  if (normalized === 'all') {
    return {
      range: 'all',
      days: null,
      cutoffIso: null,
    };
  }
  return {
    range: '30d',
    days: 30,
    cutoffIso: new Date(Date.now() - 30 * 86400000).toISOString(),
  };
}

// GET /api/v1/admin/analytics
adminGovernanceRouter.get(
  '/analytics',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { range, days, cutoffIso } = parseAnalyticsDateRange(
        req.query.range,
        '30d'
      );
      const trendDays = days ?? 30;
      const trendStartDate = new Date();
      trendStartDate.setUTCHours(0, 0, 0, 0);
      trendStartDate.setUTCDate(trendStartDate.getUTCDate() - (trendDays - 1));
      const trendStartIso = trendStartDate.toISOString();

      const summaryRes = await db.query<{
        total_users: string;
        new_users_in_range: string;
        verified_users: string;
        total_posts: string;
        posts_in_range: string;
        total_comments: string;
        comments_in_range: string;
        total_chat_messages: string;
        chat_messages_in_range: string;
        active_clubs: string;
        active_course_groups: string;
        upcoming_events: string;
        total_event_rsvps: string;
      }>(
        `SELECT
          (SELECT COUNT(*)::text FROM users) AS total_users,
          (SELECT COUNT(*)::text FROM users WHERE ($1::timestamptz IS NULL OR created_at >= $1::timestamptz)) AS new_users_in_range,
          (SELECT COUNT(*)::text FROM users WHERE is_verified = TRUE) AS verified_users,
          (SELECT COUNT(*)::text FROM posts WHERE is_deleted = FALSE) AS total_posts,
          (SELECT COUNT(*)::text FROM posts WHERE is_deleted = FALSE AND ($1::timestamptz IS NULL OR created_at >= $1::timestamptz)) AS posts_in_range,
          (SELECT COUNT(*)::text FROM post_comments WHERE is_deleted = FALSE) AS total_comments,
          (SELECT COUNT(*)::text FROM post_comments WHERE is_deleted = FALSE AND ($1::timestamptz IS NULL OR created_at >= $1::timestamptz)) AS comments_in_range,
          (SELECT COUNT(*)::text FROM chat_messages WHERE is_deleted = FALSE) AS total_chat_messages,
          (SELECT COUNT(*)::text FROM chat_messages WHERE is_deleted = FALSE AND ($1::timestamptz IS NULL OR created_at >= $1::timestamptz)) AS chat_messages_in_range,
          (SELECT COUNT(*)::text FROM clubs WHERE status = 'ACTIVE') AS active_clubs,
          (SELECT COUNT(*)::text FROM class_group WHERE status = 'ACTIVE') AS active_course_groups,
          (SELECT COUNT(*)::text FROM campus_events WHERE start_time >= CURRENT_TIMESTAMP) AS upcoming_events,
          (SELECT COUNT(*)::text FROM event_rsvps WHERE status = 'GOING' AND ($1::timestamptz IS NULL OR created_at >= $1::timestamptz)) AS total_event_rsvps`,
        [cutoffIso]
      );

      const [postTrendRes, commentTrendRes, chatTrendRes] = await Promise.all([
        db.query<{ day: string; count: string }>(
          `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                  COUNT(*)::text AS count
           FROM posts
           WHERE is_deleted = FALSE AND created_at >= $1::timestamptz
           GROUP BY day`,
          [trendStartIso]
        ),
        db.query<{ day: string; count: string }>(
          `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                  COUNT(*)::text AS count
           FROM post_comments
           WHERE is_deleted = FALSE AND created_at >= $1::timestamptz
           GROUP BY day`,
          [trendStartIso]
        ),
        db.query<{ day: string; count: string }>(
          `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                  COUNT(*)::text AS count
           FROM chat_messages
           WHERE is_deleted = FALSE AND created_at >= $1::timestamptz
           GROUP BY day`,
          [trendStartIso]
        ),
      ]);

      const postDayMap = new Map(
        postTrendRes.rows.map((r) => [r.day, Number(r.count ?? 0)])
      );
      const commentDayMap = new Map(
        commentTrendRes.rows.map((r) => [r.day, Number(r.count ?? 0)])
      );
      const chatDayMap = new Map(
        chatTrendRes.rows.map((r) => [r.day, Number(r.count ?? 0)])
      );

      const activityTrend: Array<{
        date: string;
        posts: number;
        comments: number;
        chatMessages: number;
      }> = [];
      for (let i = 0; i < trendDays; i++) {
        const d = new Date(trendStartDate.getTime() + i * 86400000);
        const key = d.toISOString().slice(0, 10);
        activityTrend.push({
          date: key,
          posts: postDayMap.get(key) ?? 0,
          comments: commentDayMap.get(key) ?? 0,
          chatMessages: chatDayMap.get(key) ?? 0,
        });
      }

      const majorsRes = await db.query<{
        department_id: string;
        code: string;
        name: string;
        student_count: string;
        new_in_range: string;
      }>(
        `SELECT d.department_id,
                d.code,
                d.name,
                COALESCE(SUM(CASE WHEN u.user_id IS NOT NULL THEN 1 ELSE 0 END), 0)::text AS student_count,
                COALESCE(SUM(CASE WHEN u.user_id IS NOT NULL AND ($1::timestamptz IS NULL OR u.created_at >= $1::timestamptz) THEN 1 ELSE 0 END), 0)::text AS new_in_range
         FROM departments d
         LEFT JOIN profiles pr ON pr.department_id = d.department_id
         LEFT JOIN users u ON u.user_id = pr.user_id
         GROUP BY d.department_id, d.code, d.name
         ORDER BY COALESCE(SUM(CASE WHEN u.user_id IS NOT NULL THEN 1 ELSE 0 END), 0) DESC, d.name ASC`,
        [cutoffIso]
      );

      const modHealthRes = await db.query<{
        post_reports_in_range: string;
        chat_reports_in_range: string;
        post_reports_resolved: string;
        chat_reports_resolved: string;
        pending_reports: string;
        quarantined_posts: string;
        quarantined_comments: string;
        quarantined_chat_messages: string;
        active_mutes: string;
        restricted_users: string;
        pending_appeals: string;
      }>(
        `SELECT
          (SELECT COUNT(*)::text FROM post_reports WHERE ($1::timestamptz IS NULL OR reported_at >= $1::timestamptz)) AS post_reports_in_range,
          (SELECT COUNT(*)::text FROM chat_reports WHERE ($1::timestamptz IS NULL OR reported_at >= $1::timestamptz)) AS chat_reports_in_range,
          (SELECT COUNT(*)::text FROM post_reports WHERE status <> 'PENDING' AND ($1::timestamptz IS NULL OR reported_at >= $1::timestamptz)) AS post_reports_resolved,
          (SELECT COUNT(*)::text FROM chat_reports WHERE status <> 'PENDING' AND ($1::timestamptz IS NULL OR reported_at >= $1::timestamptz)) AS chat_reports_resolved,
          ((SELECT COUNT(*) FROM post_reports WHERE status = 'PENDING') + (SELECT COUNT(*) FROM chat_reports WHERE status = 'PENDING'))::text AS pending_reports,
          (SELECT COUNT(*)::text FROM posts WHERE is_deleted = FALSE AND moderation_status = 'PENDING') AS quarantined_posts,
          (SELECT COUNT(*)::text FROM post_comments WHERE is_deleted = FALSE AND is_quarantined = TRUE) AS quarantined_comments,
          (SELECT COUNT(*)::text FROM chat_messages WHERE is_deleted = FALSE AND is_quarantined = TRUE) AS quarantined_chat_messages,
          (SELECT COUNT(*)::text FROM users WHERE muted_until IS NOT NULL AND muted_until > CURRENT_TIMESTAMP) AS active_mutes,
          (SELECT COUNT(*)::text FROM users WHERE is_posting_restricted = TRUE) AS restricted_users,
          (SELECT COUNT(*)::text FROM support_appeals WHERE status = 'PENDING') AS pending_appeals`,
        [cutoffIso]
      );

      const reasonBreakdownRes = await db.query<{
        reason: string;
        count: string;
      }>(
        `SELECT reason, SUM(cnt)::text AS count
         FROM (
           SELECT reason, COUNT(*)::int AS cnt
           FROM post_reports
           WHERE ($1::timestamptz IS NULL OR reported_at >= $1::timestamptz)
           GROUP BY reason
           UNION ALL
           SELECT reason, COUNT(*)::int AS cnt
           FROM chat_reports
           WHERE ($1::timestamptz IS NULL OR reported_at >= $1::timestamptz)
           GROUP BY reason
         ) combined
         GROUP BY reason
         ORDER BY SUM(cnt) DESC, reason ASC`,
        [cutoffIso]
      );

      const topCoursesRes = await db.query<{
        group_id: string;
        title: string;
        course_code: string;
        members_count: string;
        posts_count: string;
        chat_count: string;
      }>(
        `SELECT cg.group_id,
                cg.title,
                c.course_code,
                (SELECT COUNT(*) FROM class_group_members m WHERE m.group_id = cg.group_id)::text AS members_count,
                (SELECT COUNT(*) FROM posts p WHERE p.class_group_id = cg.group_id AND p.is_deleted = FALSE AND ($1::timestamptz IS NULL OR p.created_at >= $1::timestamptz))::text AS posts_count,
                (SELECT COUNT(*) FROM chat_messages cm WHERE cm.room_type = 'COURSE' AND cm.room_id = cg.group_id AND cm.is_deleted = FALSE AND ($1::timestamptz IS NULL OR cm.created_at >= $1::timestamptz))::text AS chat_count
         FROM class_group cg
         INNER JOIN courses c ON c.course_id = cg.course_id
         WHERE cg.status = 'ACTIVE'
         ORDER BY (
           (SELECT COUNT(*) FROM posts p WHERE p.class_group_id = cg.group_id AND p.is_deleted = FALSE AND ($1::timestamptz IS NULL OR p.created_at >= $1::timestamptz)) +
           (SELECT COUNT(*) FROM chat_messages cm WHERE cm.room_type = 'COURSE' AND cm.room_id = cg.group_id AND cm.is_deleted = FALSE AND ($1::timestamptz IS NULL OR cm.created_at >= $1::timestamptz))
         ) DESC,
         (SELECT COUNT(*) FROM class_group_members m WHERE m.group_id = cg.group_id) DESC
         LIMIT 5`,
        [cutoffIso]
      );

      const topClubsRes = await db.query<{
        club_id: string;
        name: string;
        category: string | null;
        members_count: string;
        posts_count: string;
        chat_count: string;
      }>(
        `SELECT cl.club_id,
                cl.name,
                cl.category,
                (SELECT COUNT(*) FROM club_members m WHERE m.club_id = cl.club_id AND m.status = 'ACTIVE')::text AS members_count,
                (SELECT COUNT(*) FROM posts p WHERE p.club_id = cl.club_id AND p.is_deleted = FALSE AND ($1::timestamptz IS NULL OR p.created_at >= $1::timestamptz))::text AS posts_count,
                (SELECT COUNT(*) FROM chat_messages cm WHERE cm.room_type = 'CLUB' AND cm.room_id = cl.club_id AND cm.is_deleted = FALSE AND ($1::timestamptz IS NULL OR cm.created_at >= $1::timestamptz))::text AS chat_count
         FROM clubs cl
         WHERE cl.status = 'ACTIVE'
         ORDER BY (
           (SELECT COUNT(*) FROM posts p WHERE p.club_id = cl.club_id AND p.is_deleted = FALSE AND ($1::timestamptz IS NULL OR p.created_at >= $1::timestamptz)) +
           (SELECT COUNT(*) FROM chat_messages cm WHERE cm.room_type = 'CLUB' AND cm.room_id = cl.club_id AND cm.is_deleted = FALSE AND ($1::timestamptz IS NULL OR cm.created_at >= $1::timestamptz))
         ) DESC,
         (SELECT COUNT(*) FROM club_members m WHERE m.club_id = cl.club_id AND m.status = 'ACTIVE') DESC
         LIMIT 5`,
        [cutoffIso]
      );

      const storageRes = await db.query<{
        upload_tickets_count: string;
        upload_tickets_bytes: string;
        course_files_count: string;
        course_files_bytes: string;
        club_files_count: string;
        club_files_bytes: string;
      }>(`
        SELECT
          (SELECT COUNT(*)::text FROM upload_tickets) AS upload_tickets_count,
          (SELECT COALESCE(SUM(size_bytes), 0)::text FROM upload_tickets) AS upload_tickets_bytes,
          (SELECT COUNT(*)::text FROM course_group_files) AS course_files_count,
          (SELECT COALESCE(SUM(size_bytes), 0)::text FROM course_group_files) AS course_files_bytes,
          (SELECT COUNT(*)::text FROM club_files) AS club_files_count,
          (SELECT COALESCE(SUM(size_bytes), 0)::text FROM club_files) AS club_files_bytes
      `);

      const sum = summaryRes.rows[0];
      const mh = modHealthRes.rows[0];
      const totalReportsInRange =
        Number(mh.post_reports_in_range ?? 0) +
        Number(mh.chat_reports_in_range ?? 0);
      const resolvedReportsInRange =
        Number(mh.post_reports_resolved ?? 0) +
        Number(mh.chat_reports_resolved ?? 0);
      const resolutionRatePct =
        totalReportsInRange > 0
          ? Math.round((resolvedReportsInRange / totalReportsInRange) * 100)
          : 100;

      const st = storageRes.rows[0];
      const uploadTicketsCount = Number(st.upload_tickets_count ?? 0);
      const uploadTicketsBytes = Number(st.upload_tickets_bytes ?? 0);
      const courseFilesCount = Number(st.course_files_count ?? 0);
      const courseFilesBytes = Number(st.course_files_bytes ?? 0);
      const clubFilesCount = Number(st.club_files_count ?? 0);
      const clubFilesBytes = Number(st.club_files_bytes ?? 0);
      const totalBytes = Math.max(
        uploadTicketsBytes,
        courseFilesBytes + clubFilesBytes
      );

      return sendSuccess(res, {
        range,
        generatedAt: new Date().toISOString(),
        summary: {
          totalUsers: Number(sum.total_users ?? 0),
          newUsersInRange: Number(sum.new_users_in_range ?? 0),
          verifiedUsers: Number(sum.verified_users ?? 0),
          totalPosts: Number(sum.total_posts ?? 0),
          postsInRange: Number(sum.posts_in_range ?? 0),
          totalComments: Number(sum.total_comments ?? 0),
          commentsInRange: Number(sum.comments_in_range ?? 0),
          totalChatMessages: Number(sum.total_chat_messages ?? 0),
          chatMessagesInRange: Number(sum.chat_messages_in_range ?? 0),
          activeClubs: Number(sum.active_clubs ?? 0),
          activeCourseGroups: Number(sum.active_course_groups ?? 0),
          upcomingEvents: Number(sum.upcoming_events ?? 0),
          totalEventRsvps: Number(sum.total_event_rsvps ?? 0),
        },
        activityTrend,
        studentsByMajor: majorsRes.rows.map((m) => ({
          departmentId: m.department_id,
          code: m.code,
          name: m.name,
          studentCount: Number(m.student_count ?? 0),
          newInRange: Number(m.new_in_range ?? 0),
        })),
        moderationHealth: {
          totalReportsInRange,
          resolvedReports: resolvedReportsInRange,
          pendingReports: Number(mh.pending_reports ?? 0),
          resolutionRatePct,
          quarantinedPosts: Number(mh.quarantined_posts ?? 0),
          quarantinedComments: Number(mh.quarantined_comments ?? 0),
          quarantinedChatMessages: Number(mh.quarantined_chat_messages ?? 0),
          activeMutes: Number(mh.active_mutes ?? 0),
          restrictedUsers: Number(mh.restricted_users ?? 0),
          pendingAppeals: Number(mh.pending_appeals ?? 0),
          reportsByReason: reasonBreakdownRes.rows.map((r) => ({
            reason: r.reason,
            count: Number(r.count ?? 0),
          })),
        },
        campusEngagement: {
          topCourses: topCoursesRes.rows.map((c) => {
            const postsCount = Number(c.posts_count ?? 0);
            const chatCount = Number(c.chat_count ?? 0);
            return {
              groupId: c.group_id,
              title: c.title,
              courseCode: c.course_code,
              membersCount: Number(c.members_count ?? 0),
              postsCount,
              chatCount,
              activityCount: postsCount + chatCount,
            };
          }),
          topClubs: topClubsRes.rows.map((c) => {
            const postsCount = Number(c.posts_count ?? 0);
            const chatCount = Number(c.chat_count ?? 0);
            return {
              clubId: c.club_id,
              name: c.name,
              category: c.category,
              membersCount: Number(c.members_count ?? 0),
              postsCount,
              chatCount,
              activityCount: postsCount + chatCount,
            };
          }),
          storage: {
            totalFiles: Math.max(
              uploadTicketsCount,
              courseFilesCount + clubFilesCount
            ),
            uploadTicketsCount,
            courseFilesCount,
            clubFilesCount,
            totalBytes,
            totalMegabytes: Number((totalBytes / (1024 * 1024)).toFixed(2)),
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/activity-logs (Unified Admin Audit Logs + User Sanctions)
adminGovernanceRouter.get(
  '/activity-logs',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        40,
        200
      );
      const source = ((req.query.source as string | undefined) || 'ALL')
        .trim()
        .toUpperCase();
      const actionType = (req.query.actionType as string | undefined)
        ?.trim()
        .toUpperCase();
      const search = (req.query.search as string | undefined)?.trim();
      const { cutoffIso } = parseAnalyticsDateRange(req.query.range, 'all');

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (source === 'AUDIT' || source === 'SANCTION' || source === 'SANCTIONS') {
        params.push(source === 'SANCTIONS' ? 'SANCTION' : source);
        conditions.push(`source = $${params.length}`);
      }

      if (actionType && actionType !== 'ALL') {
        if (actionType.endsWith('*')) {
          params.push(`${actionType.slice(0, -1)}%`);
          conditions.push(`action_type ILIKE $${params.length}`);
        } else {
          params.push(actionType);
          conditions.push(`action_type = $${params.length}`);
        }
      }

      if (cutoffIso) {
        params.push(cutoffIso);
        conditions.push(`created_at >= $${params.length}::timestamptz`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(action_type ILIKE $${params.length}
            OR target_type ILIKE $${params.length}
            OR COALESCE(actor_name, '') ILIKE $${params.length}
            OR COALESCE(actor_username, '') ILIKE $${params.length}
            OR COALESCE(target_user_name, '') ILIKE $${params.length}
            OR COALESCE(target_username, '') ILIKE $${params.length}
            OR COALESCE(raw_details, '') ILIKE $${params.length})`
        );
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const unifiedCte = `
        WITH unified AS (
          SELECT
            l.log_id AS id,
            'AUDIT'::text AS source,
            l.action_type,
            l.target_type,
            l.target_id,
            l.admin_id AS actor_id,
            ap.full_name AS actor_name,
            ap.username AS actor_username,
            NULL::text AS target_user_name,
            NULL::text AS target_username,
            COALESCE(l.action_details, '')::text AS raw_details,
            TRUE AS is_active,
            NULL::timestamptz AS expires_at,
            l.created_at
          FROM admin_audit_logs l
          LEFT JOIN profiles ap ON ap.user_id = l.admin_id

          UNION ALL

          SELECT
            s.sanction_id AS id,
            'SANCTION'::text AS source,
            s.sanction_type AS action_type,
            'USER'::text AS target_type,
            s.user_id AS target_id,
            s.issued_by AS actor_id,
            ap.full_name AS actor_name,
            ap.username AS actor_username,
            tp.full_name AS target_user_name,
            tp.username AS target_username,
            COALESCE(s.reason, '')::text AS raw_details,
            s.is_active,
            s.expires_at,
            s.created_at
          FROM user_sanctions s
          LEFT JOIN profiles ap ON ap.user_id = s.issued_by
          LEFT JOIN profiles tp ON tp.user_id = s.user_id
        )
      `;

      const countRes = await db.query<{ count: string }>(
        `${unifiedCte}
         SELECT COUNT(*)::text AS count
         FROM unified
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        id: string;
        source: 'AUDIT' | 'SANCTION';
        action_type: string;
        target_type: string;
        target_id: string | null;
        actor_id: string;
        actor_name: string | null;
        actor_username: string | null;
        target_user_name: string | null;
        target_username: string | null;
        raw_details: string | null;
        is_active: boolean;
        expires_at: Date | string | null;
        created_at: Date | string;
      }>(
        `${unifiedCte}
         SELECT id, source, action_type, target_type, target_id,
                actor_id, actor_name, actor_username,
                target_user_name, target_username,
                raw_details, is_active, expires_at, created_at
         FROM unified
         ${whereSql}
         ORDER BY created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const items = listRes.rows.map((row) => ({
        id: row.id,
        source: row.source,
        actionType: row.action_type,
        targetType: row.target_type,
        targetId: row.target_id,
        actorId: row.actor_id,
        actorName: row.actor_name,
        actorUsername: row.actor_username,
        targetUserName: row.target_user_name,
        targetUsername: row.target_username,
        details: row.raw_details,
        isActive: Boolean(row.is_active),
        expiresAt: row.expires_at
          ? new Date(row.expires_at).toISOString()
          : null,
        createdAt: new Date(row.created_at).toISOString(),
      }));

      return sendPaginated(res, items, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/system-logs
adminGovernanceRouter.get(
  '/system-logs',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await flushSystemLogs();

      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        50,
        200
      );
      const level = ((req.query.level as string | undefined) || 'ALL')
        .trim()
        .toUpperCase();
      const category = ((req.query.category as string | undefined) || 'ALL')
        .trim()
        .toUpperCase();
      const search = (req.query.search as string | undefined)?.trim();
      const { cutoffIso } = parseAnalyticsDateRange(req.query.range, '30d');

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (level !== 'ALL' && ['INFO', 'WARN', 'ERROR'].includes(level)) {
        params.push(level);
        conditions.push(`l.level = $${params.length}`);
      }

      if (
        category !== 'ALL' &&
        ['AUTH', 'SECURITY', 'API_ERROR', 'RATE_LIMIT'].includes(category)
      ) {
        params.push(category);
        conditions.push(`l.category = $${params.length}`);
      }

      if (cutoffIso) {
        params.push(cutoffIso);
        conditions.push(`l.created_at >= $${params.length}::timestamptz`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(l.event_type ILIKE $${params.length}
            OR l.message ILIKE $${params.length}
            OR COALESCE(l.path, '') ILIKE $${params.length}
            OR COALESCE(l.masked_ip, '') ILIKE $${params.length}
            OR COALESCE(p.username, '') ILIKE $${params.length})`
        );
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM system_event_logs l
         LEFT JOIN profiles p ON p.user_id = l.user_id
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        log_id: string;
        level: 'INFO' | 'WARN' | 'ERROR';
        category: 'AUTH' | 'SECURITY' | 'API_ERROR' | 'RATE_LIMIT';
        event_type: string;
        status_code: number | null;
        method: string | null;
        path: string | null;
        user_id: string | null;
        user_name: string | null;
        username: string | null;
        masked_ip: string | null;
        message: string;
        metadata: Record<string, unknown> | string | null;
        created_at: Date | string;
      }>(
        `SELECT l.log_id, l.level, l.category, l.event_type, l.status_code,
                l.method, l.path, l.user_id,
                p.full_name AS user_name, p.username,
                l.masked_ip, l.message, l.metadata, l.created_at
         FROM system_event_logs l
         LEFT JOIN profiles p ON p.user_id = l.user_id
         ${whereSql}
         ORDER BY l.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const logs = listRes.rows.map((l) => ({
        logId: l.log_id,
        level: l.level,
        category: l.category,
        eventType: l.event_type,
        statusCode: l.status_code,
        method: l.method,
        path: l.path,
        userId: l.user_id,
        userName: l.user_name,
        username: l.username,
        maskedIp: l.masked_ip,
        message: l.message,
        metadata:
          typeof l.metadata === 'string'
            ? (() => {
                try {
                  return JSON.parse(l.metadata);
                } catch {
                  return {};
                }
              })()
            : l.metadata || {},
        createdAt: new Date(l.created_at).toISOString(),
      }));

      return sendPaginated(res, logs, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/admin/system-logs/prune
adminGovernanceRouter.delete(
  '/system-logs/prune',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawDays = Number(req.query.days ?? 90);
      const olderThanDays = Number.isFinite(rawDays)
        ? Math.min(3650, Math.max(1, Math.floor(rawDays)))
        : 90;

      const deletedCount = await pruneSystemEventLogs(olderThanDays);

      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, 'PRUNE_SYSTEM_LOGS', 'SYSTEM', $1, $2)`,
        [
          req.user!.userId,
          JSON.stringify({ olderThanDays, deletedCount }),
        ]
      );

      return sendSuccess(res, {
        deletedCount,
        olderThanDays,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// MODERATION WATCHLIST RULES (/api/v1/admin/watchlist)
// ============================================================================

const createWatchlistRuleSchema = z.object({
  pattern: z.string().trim().min(2).max(200),
  matchType: z.enum(['KEYWORD', 'DOMAIN']).default('KEYWORD'),
  actionMode: z.enum(['FLAG', 'QUARANTINE']).default('FLAG'),
  reasonLabel: z.string().trim().min(2).max(150).default('WATCHLIST_MATCH'),
});

const updateWatchlistRuleSchema = z
  .object({
    isActive: z.boolean().optional(),
    actionMode: z.enum(['FLAG', 'QUARANTINE']).optional(),
    reasonLabel: z.string().trim().min(2).max(150).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one watchlist field must be provided.',
  });

// GET /api/v1/admin/watchlist
adminGovernanceRouter.get(
  '/watchlist',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const listRes = await db.query<{
        rule_id: string;
        pattern: string;
        match_type: 'KEYWORD' | 'DOMAIN';
        action_mode: 'FLAG' | 'QUARANTINE';
        reason_label: string;
        is_active: boolean;
        hit_count: number;
        created_by: string;
        creator_name: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT w.rule_id, w.pattern, w.match_type, w.action_mode,
                w.reason_label, w.is_active, w.hit_count, w.created_by,
                p.full_name AS creator_name, w.created_at, w.updated_at
         FROM moderation_watchlist w
         LEFT JOIN profiles p ON p.user_id = w.created_by
         ORDER BY w.is_active DESC, w.hit_count DESC, w.created_at DESC`
      );

      return sendSuccess(
        res,
        listRes.rows.map((w) => ({
          ruleId: w.rule_id,
          pattern: w.pattern,
          matchType: w.match_type,
          actionMode: w.action_mode,
          reasonLabel: w.reason_label,
          isActive: Boolean(w.is_active),
          hitCount: Number(w.hit_count ?? 0),
          createdBy: w.created_by,
          creatorName: w.creator_name || 'Admin',
          createdAt: new Date(w.created_at).toISOString(),
          updatedAt: new Date(w.updated_at).toISOString(),
        }))
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/watchlist
adminGovernanceRouter.post(
  '/watchlist',
  validate({ body: createWatchlistRuleSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { pattern, matchType, actionMode, reasonLabel } = req.body;
      const adminId = req.user!.userId;

      const dupCheck = await db.query(
        'SELECT rule_id FROM moderation_watchlist WHERE LOWER(pattern) = LOWER($1)',
        [pattern]
      );
      if (dupCheck.rowCount > 0) {
        throw new ConflictError('A watchlist rule with this pattern already exists.');
      }

      const inserted = await db.query<{
        rule_id: string;
        pattern: string;
        match_type: 'KEYWORD' | 'DOMAIN';
        action_mode: 'FLAG' | 'QUARANTINE';
        reason_label: string;
        is_active: boolean;
        hit_count: number;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `INSERT INTO moderation_watchlist (pattern, match_type, action_mode, reason_label, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING rule_id, pattern, match_type, action_mode, reason_label, is_active, hit_count, created_at, updated_at`,
        [pattern, matchType, actionMode, reasonLabel, adminId]
      );

      const w = inserted.rows[0];

      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, 'WATCHLIST_RULE_CREATED', 'WATCHLIST', $2, $3)`,
        [
          adminId,
          w.rule_id,
          JSON.stringify({ pattern, matchType, actionMode, reasonLabel }),
        ]
      );

      return sendCreated(res, {
        ruleId: w.rule_id,
        pattern: w.pattern,
        matchType: w.match_type,
        actionMode: w.action_mode,
        reasonLabel: w.reason_label,
        isActive: Boolean(w.is_active),
        hitCount: Number(w.hit_count ?? 0),
        createdBy: adminId,
        createdAt: new Date(w.created_at).toISOString(),
        updatedAt: new Date(w.updated_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/admin/watchlist/:ruleId
adminGovernanceRouter.patch(
  '/watchlist/:ruleId',
  validate({ body: updateWatchlistRuleSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { ruleId } = req.params;
      const { isActive, actionMode, reasonLabel } = req.body;
      const adminId = req.user!.userId;

      const updated = await db.query<{
        rule_id: string;
        pattern: string;
        match_type: 'KEYWORD' | 'DOMAIN';
        action_mode: 'FLAG' | 'QUARANTINE';
        reason_label: string;
        is_active: boolean;
        hit_count: number;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `UPDATE moderation_watchlist
         SET is_active = COALESCE($2, is_active),
             action_mode = COALESCE($3, action_mode),
             reason_label = COALESCE($4, reason_label),
             updated_at = CURRENT_TIMESTAMP
         WHERE rule_id = $1
         RETURNING rule_id, pattern, match_type, action_mode, reason_label, is_active, hit_count, created_at, updated_at`,
        [ruleId, isActive ?? null, actionMode ?? null, reasonLabel ?? null]
      );

      if (updated.rowCount === 0) {
        throw new NotFoundError('Watchlist rule not found.');
      }

      const w = updated.rows[0];
      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, 'WATCHLIST_RULE_UPDATED', 'WATCHLIST', $2, $3)`,
        [
          adminId,
          w.rule_id,
          JSON.stringify({
            pattern: w.pattern,
            isActive: w.is_active,
            actionMode: w.action_mode,
          }),
        ]
      );

      return sendSuccess(res, {
        ruleId: w.rule_id,
        pattern: w.pattern,
        matchType: w.match_type,
        actionMode: w.action_mode,
        reasonLabel: w.reason_label,
        isActive: Boolean(w.is_active),
        hitCount: Number(w.hit_count ?? 0),
        createdAt: new Date(w.created_at).toISOString(),
        updatedAt: new Date(w.updated_at).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/admin/watchlist/:ruleId
adminGovernanceRouter.delete(
  '/watchlist/:ruleId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { ruleId } = req.params;
      const adminId = req.user!.userId;

      const deleted = await db.query<{ rule_id: string; pattern: string }>(
        `DELETE FROM moderation_watchlist
         WHERE rule_id = $1
         RETURNING rule_id, pattern`,
        [ruleId]
      );

      if (deleted.rowCount === 0) {
        throw new NotFoundError('Watchlist rule not found.');
      }

      await db.query(
        `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
         VALUES ($1, 'WATCHLIST_RULE_DELETED', 'WATCHLIST', $2, $3)`,
        [adminId, ruleId, JSON.stringify({ pattern: deleted.rows[0].pattern })]
      );

      return sendSuccess(res, { deleted: true, ruleId });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/stats
adminGovernanceRouter.get(
  '/stats',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const statsRes = await db.query<{
        total_users: string;
        verified_users: string;
        pending_club_requests: string;
        pending_course_group_requests: string;
        pending_event_requests: string;
        pending_reports: string;
        pending_chat_reports: string;
        deleted_posts_count: string;
        restricted_users_count: string;
        active_mutes_count: string;
        pending_appeals_count: string;
        escalated_count: string;
        active_watchlist_rules_count: string;
        active_clubs: string;
        total_posts: string;
        upcoming_events: string;
        waiting_support_count: string;
        active_support_count: string;
      }>(`
        SELECT
          (SELECT COUNT(*)::text FROM users) AS total_users,
          (SELECT COUNT(*)::text FROM users WHERE is_verified = TRUE) AS verified_users,
          (SELECT COUNT(*)::text FROM club_creation_requests WHERE status = 'PENDING') AS pending_club_requests,
          (SELECT COUNT(*)::text FROM course_group_requests WHERE status = 'PENDING') AS pending_course_group_requests,
          (SELECT COUNT(*)::text FROM campus_events WHERE status = 'PENDING') AS pending_event_requests,
          (SELECT COUNT(*)::text FROM post_reports WHERE status = 'PENDING') AS pending_reports,
          (SELECT COUNT(*)::text FROM chat_reports WHERE status = 'PENDING') AS pending_chat_reports,
          (SELECT COUNT(*)::text FROM posts WHERE is_deleted = TRUE) AS deleted_posts_count,
          (SELECT COUNT(*)::text FROM users WHERE is_posting_restricted = TRUE) AS restricted_users_count,
          (SELECT COUNT(*)::text FROM users WHERE muted_until IS NOT NULL AND muted_until > CURRENT_TIMESTAMP) AS active_mutes_count,
          (SELECT COUNT(*)::text FROM support_appeals WHERE status = 'PENDING') AS pending_appeals_count,
          ((SELECT COUNT(*) FROM post_reports WHERE status = 'PENDING' AND is_escalated = TRUE) +
           (SELECT COUNT(*) FROM chat_reports WHERE status = 'PENDING' AND is_escalated = TRUE))::text AS escalated_count,
          (SELECT COUNT(*)::text FROM moderation_watchlist WHERE is_active = TRUE) AS active_watchlist_rules_count,
          (SELECT COUNT(*)::text FROM clubs WHERE status = 'ACTIVE') AS active_clubs,
          (SELECT COUNT(*)::text FROM posts WHERE is_deleted = FALSE) AS total_posts,
          (SELECT COUNT(*)::text FROM campus_events WHERE status = 'APPROVED' AND start_time >= CURRENT_TIMESTAMP) AS upcoming_events,
          (SELECT COUNT(*)::text FROM support_sessions WHERE state = 'WAITING_FOR_HUMAN') AS waiting_support_count,
          (SELECT COUNT(*)::text FROM support_sessions WHERE state = 'HUMAN_ACTIVE') AS active_support_count
      `);

      const s = statsRes.rows[0];
      return sendSuccess(res, {
        totalUsers: Number(s.total_users ?? 0),
        verifiedUsers: Number(s.verified_users ?? 0),
        pendingClubRequests: Number(s.pending_club_requests ?? 0),
        pendingCourseGroupRequests: Number(s.pending_course_group_requests ?? 0),
        pendingEventRequests: Number(s.pending_event_requests ?? 0),
        pendingReports: Number(s.pending_reports ?? 0),
        pendingChatReports: Number(s.pending_chat_reports ?? 0),
        deletedPostsCount: Number(s.deleted_posts_count ?? 0),
        restrictedUsersCount: Number(s.restricted_users_count ?? 0),
        activeMutesCount: Number(s.active_mutes_count ?? 0),
        pendingAppealsCount: Number(s.pending_appeals_count ?? 0),
        escalatedCount: Number(s.escalated_count ?? 0),
        activeWatchlistRulesCount: Number(s.active_watchlist_rules_count ?? 0),
        activeClubs: Number(s.active_clubs ?? 0),
        totalPosts: Number(s.total_posts ?? 0),
        upcomingEvents: Number(s.upcoming_events ?? 0),
        waitingSupportCount: Number(s.waiting_support_count ?? 0),
        activeSupportCount: Number(s.active_support_count ?? 0),
      });
    } catch (err) {
      next(err);
    }
  }
);
