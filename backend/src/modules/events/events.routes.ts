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
import { sendCreated, sendSuccess } from '../../utils/response.js';
import { canManageClub } from '../clubs/clubs.routes.js';

const router = Router();

const createEventSchema = z
  .object({
    clubId: z
      .string()
      .uuid('Club ID must be a valid UUID')
      .nullable()
      .optional(),
    classGroupId: z
      .string()
      .uuid('Class Group ID must be a valid UUID')
      .nullable()
      .optional(),
    title: z
      .string({ required_error: 'Event title is required' })
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(200, 'Title cannot exceed 200 characters'),
    description: z.string().trim().max(3000).optional().default(''),
    location: z.string().trim().max(255).optional().default(''),
    startTime: z
      .string({ required_error: 'Start time is required' })
      .datetime({ offset: true, message: 'startTime must be a valid ISO date' }),
    endTime: z
      .string({ required_error: 'End time is required' })
      .datetime({ offset: true, message: 'endTime must be a valid ISO date' }),
  })
  .refine((data) => !(data.clubId && data.classGroupId), {
    message: 'An event cannot belong to both a club and a course group',
    path: ['clubId'],
  })
  .refine(
    (data) =>
      new Date(data.endTime).getTime() > new Date(data.startTime).getTime(),
    {
      message: 'End time must be after start time',
      path: ['endTime'],
    }
  );

const updateEventSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(3000).optional(),
  location: z.string().trim().max(255).optional(),
  startTime: z.string().datetime({ offset: true }).optional(),
  endTime: z.string().datetime({ offset: true }).optional(),
});

function formatEventRow(row: {
  event_id: string;
  club_id: string | null;
  club_name?: string | null;
  club_logo_url?: string | null;
  class_group_id?: string | null;
  class_group_title?: string | null;
  created_by?: string | null;
  title: string;
  description: string;
  location: string;
  start_time: Date | string;
  end_time: Date | string;
  going_count: string | number;
  is_going: boolean;
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by?: string | null;
  review_note?: string | null;
  reviewed_at?: Date | string | null;
  created_at?: Date | string;
}) {
  return {
    eventId: row.event_id,
    clubId: row.club_id ?? null,
    clubName: row.club_name ?? null,
    clubLogoUrl: row.club_logo_url ?? null,
    classGroupId: row.class_group_id ?? null,
    classGroupTitle: row.class_group_title ?? null,
    createdBy: row.created_by ?? null,
    title: row.title,
    description: row.description,
    club: row.club_id
      ? {
          clubId: row.club_id,
          name: row.club_name || 'Campus Club',
          logoUrl: row.club_logo_url ?? null,
        }
      : null,
    location: row.location,
    startTime: new Date(row.start_time).toISOString(),
    endTime: new Date(row.end_time).toISOString(),
    goingCount: Number(row.going_count ?? 0),
    isGoing: Boolean(row.is_going),
    status: row.status ?? 'APPROVED',
    reviewedBy: row.reviewed_by ?? null,
    reviewNote: row.review_note ?? null,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    ...(row.created_at
      ? { createdAt: new Date(row.created_at).toISOString() }
      : {}),
  };
}

// GET /api/v1/events (Public/general calendar — APPROVED events only)
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const from = req.query.from as string | undefined;
      const to = req.query.to as string | undefined;
      const clubId = (req.query.clubId || req.query.club_id) as
        | string
        | undefined;
      const classGroupId = (req.query.classGroupId ||
        req.query.class_group_id) as string | undefined;

      const conditions: string[] = [`e.status = 'APPROVED'`];
      const params: unknown[] = [];

      if (from) {
        const fromDate = new Date(from);
        if (Number.isNaN(fromDate.getTime())) {
          throw new ValidationError('Invalid "from" ISO date parameter.', [
            { field: 'from', issue: 'Must be a valid ISO date string' },
          ]);
        }
        params.push(fromDate.toISOString());
        conditions.push(`e.start_time >= $${params.length}`);
      }

      if (to) {
        const toDate = new Date(to);
        if (Number.isNaN(toDate.getTime())) {
          throw new ValidationError('Invalid "to" ISO date parameter.', [
            { field: 'to', issue: 'Must be a valid ISO date string' },
          ]);
        }
        params.push(toDate.toISOString());
        conditions.push(`e.start_time <= $${params.length}`);
      }

      if (clubId) {
        params.push(clubId);
        conditions.push(`e.club_id = $${params.length}`);
      }

      if (classGroupId) {
        params.push(classGroupId);
        conditions.push(`e.class_group_id = $${params.length}`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const userIdParamIdx = params.length + 1;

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
        is_going: boolean;
      }>(
        `SELECT e.event_id, e.club_id, e.class_group_id, e.created_by,
                c.name AS club_name, c.logo_url AS club_logo_url,
                cg.title AS class_group_title,
                e.title, e.description, e.location, e.start_time, e.end_time,
                e.status, e.reviewed_by, e.review_note, e.reviewed_at, e.created_at,
                (SELECT COUNT(*)::text FROM event_rsvps r WHERE r.event_id = e.event_id) AS going_count,
                EXISTS (
                  SELECT 1 FROM event_rsvps r2
                  WHERE r2.event_id = e.event_id AND r2.user_id = $${userIdParamIdx}
                ) AS is_going
         FROM campus_events e
         LEFT JOIN clubs c ON c.club_id = e.club_id
         LEFT JOIN class_group cg ON cg.group_id = e.class_group_id
         ${whereSql}
         ORDER BY e.start_time ASC`,
        [...params, userId]
      );

      const events = listRes.rows.map(formatEventRow);
      return sendSuccess(res, events);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/events/mine (Authenticated user's own events across all statuses)
router.get(
  '/mine',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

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
        is_going: boolean;
      }>(
        `SELECT e.event_id, e.club_id, e.class_group_id, e.created_by,
                c.name AS club_name, c.logo_url AS club_logo_url,
                cg.title AS class_group_title,
                e.title, e.description, e.location, e.start_time, e.end_time,
                e.status, e.reviewed_by, e.review_note, e.reviewed_at, e.created_at,
                (SELECT COUNT(*)::text FROM event_rsvps r WHERE r.event_id = e.event_id) AS going_count,
                EXISTS (
                  SELECT 1 FROM event_rsvps r2
                  WHERE r2.event_id = e.event_id AND r2.user_id = $1
                ) AS is_going
         FROM campus_events e
         LEFT JOIN clubs c ON c.club_id = e.club_id
         LEFT JOIN class_group cg ON cg.group_id = e.class_group_id
         WHERE e.created_by = $1
         ORDER BY CASE WHEN e.status = 'PENDING' THEN 0 WHEN e.status = 'REJECTED' THEN 1 ELSE 2 END ASC,
                  e.created_at DESC`,
        [userId]
      );

      return sendSuccess(res, listRes.rows.map(formatEventRow));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/events/:eventId
router.get(
  '/:eventId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = req.params;
      const userId = req.user!.userId;

      const resEvent = await db.query<{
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
        is_going: boolean;
      }>(
        `SELECT e.event_id, e.club_id, e.class_group_id, e.created_by,
                c.name AS club_name, c.logo_url AS club_logo_url,
                cg.title AS class_group_title,
                e.title, e.description, e.location, e.start_time, e.end_time,
                e.status, e.reviewed_by, e.review_note, e.reviewed_at, e.created_at,
                (SELECT COUNT(*)::text FROM event_rsvps r WHERE r.event_id = e.event_id) AS going_count,
                EXISTS (
                  SELECT 1 FROM event_rsvps r2
                  WHERE r2.event_id = e.event_id AND r2.user_id = $2
                ) AS is_going
         FROM campus_events e
         LEFT JOIN clubs c ON c.club_id = e.club_id
         LEFT JOIN class_group cg ON cg.group_id = e.class_group_id
         WHERE e.event_id = $1`,
        [eventId, userId]
      );

      if (resEvent.rowCount === 0) {
        throw new NotFoundError('Campus event not found.');
      }

      const row = resEvent.rows[0];
      if (
        row.status !== 'APPROVED' &&
        row.created_by !== userId &&
        req.user!.role !== 'ADMIN'
      ) {
        throw new NotFoundError('Campus event not found.');
      }

      return sendSuccess(res, formatEventRow(row));
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/events
router.post(
  '/',
  authenticate,
  requireCanWrite,
  validate({ body: createEventSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const {
        clubId = null,
        classGroupId = null,
        title,
        description = '',
        location = '',
        startTime,
        endTime,
      } = req.body;

      let club: {
        club_id: string;
        name: string;
        logo_url: string | null;
      } | null = null;
      let classGroup: {
        group_id: string;
        title: string;
      } | null = null;

      if (clubId) {
        const clubRes = await db.query<{
          club_id: string;
          name: string;
          logo_url: string | null;
          status: string;
        }>(
          'SELECT club_id, name, logo_url, status FROM clubs WHERE club_id = $1',
          [clubId]
        );
        if (clubRes.rowCount === 0) {
          throw new NotFoundError('Club not found.');
        }
        if (clubRes.rows[0].status !== 'ACTIVE') {
          throw new ConflictError('Cannot publish events for a suspended club.');
        }

        const allowed = await canManageClub(clubId, userId, req.user!.role);
        if (!allowed) {
          throw new ForbiddenError(
            'Only club leaders or administrators can publish events for this club.'
          );
        }
        club = clubRes.rows[0];
      } else if (classGroupId) {
        const groupRes = await db.query<{
          group_id: string;
          title: string;
          status: string;
        }>(
          'SELECT group_id, title, status FROM class_group WHERE group_id = $1',
          [classGroupId]
        );
        if (groupRes.rowCount === 0) {
          throw new NotFoundError('Course group not found.');
        }
        if (groupRes.rows[0].status !== 'ACTIVE') {
          throw new ConflictError(
            'Cannot publish events for an archived course group.'
          );
        }
        if (req.user!.role !== 'ADMIN' && req.user!.role !== 'FACULTY') {
          const memberCheck = await db.query(
            `SELECT membership_id FROM class_group_members
             WHERE group_id = $1 AND user_id = $2`,
            [classGroupId, userId]
          );
          if (memberCheck.rowCount === 0) {
            throw new ForbiddenError(
              'You must be enrolled in this course group to create an event for it.'
            );
          }
        }
        classGroup = groupRes.rows[0];
      }

      const isAdmin = req.user!.role === 'ADMIN';
      const eventStatus: 'PENDING' | 'APPROVED' = isAdmin
        ? 'APPROVED'
        : 'PENDING';

      const inserted = await db.query<{
        event_id: string;
        club_id: string | null;
        class_group_id: string | null;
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
      }>(
        `INSERT INTO campus_events (
           club_id, class_group_id, created_by, title, description, location,
           start_time, end_time, status, reviewed_by, reviewed_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING event_id, club_id, class_group_id, created_by, title, description,
                   location, start_time, end_time, status, reviewed_by, review_note,
                   reviewed_at, created_at`,
        [
          clubId,
          classGroupId,
          userId,
          title,
          description,
          location || 'Campus',
          startTime,
          endTime,
          eventStatus,
          isAdmin ? userId : null,
          isAdmin ? new Date().toISOString() : null,
        ]
      );

      const ev = inserted.rows[0];

      // Notify active club members immediately only when the event is already APPROVED
      if (eventStatus === 'APPROVED' && clubId && club) {
        await db.runAsSystem(() =>
          db.query(
            `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
             SELECT m.user_id, 'CLUB_EVENT', $3, $4, 'EVENT', $5
             FROM club_members m
             LEFT JOIN notification_preferences np ON np.user_id = m.user_id
             WHERE m.club_id = $1
               AND m.status = 'ACTIVE'
               AND m.user_id != $2
               AND COALESCE(np.club_events, TRUE) = TRUE`,
            [
              clubId,
              userId,
              `New Event: ${title}`,
              `${club.name} scheduled "${title}" at ${location || 'Campus'}.`,
              ev.event_id,
            ]
          )
        );
      }

      return sendCreated(
        res,
        formatEventRow({
          ...ev,
          club_name: club?.name ?? null,
          club_logo_url: club?.logo_url ?? null,
          class_group_title: classGroup?.title ?? null,
          going_count: 0,
          is_going: false,
        }),
        eventStatus === 'PENDING'
          ? 'Your event has been submitted and is pending admin approval.'
          : 'Event published successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/events/:eventId
router.patch(
  '/:eventId',
  authenticate,
  requireCanWrite,
  validate({ body: updateEventSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = req.params;
      const userId = req.user!.userId;

      const existing = await db.query<{
        event_id: string;
        club_id: string | null;
        created_by: string | null;
        title: string;
        description: string;
        location: string;
        start_time: Date | string;
        end_time: Date | string;
      }>(
        `SELECT event_id, club_id, created_by, title, description, location, start_time, end_time
         FROM campus_events
         WHERE event_id = $1`,
        [eventId]
      );

      if (existing.rowCount === 0) {
        throw new NotFoundError('Campus event not found.');
      }

      const curr = existing.rows[0];
      const allowed = curr.club_id
        ? await canManageClub(curr.club_id, userId, req.user!.role)
        : curr.created_by === userId || req.user!.role === 'ADMIN';
      if (!allowed) {
        throw new ForbiddenError(
          'You do not have permission to update this event.'
        );
      }

      const newStart = req.body.startTime ?? new Date(curr.start_time).toISOString();
      const newEnd = req.body.endTime ?? new Date(curr.end_time).toISOString();

      if (new Date(newEnd).getTime() <= new Date(newStart).getTime()) {
        throw new ValidationError('endTime must be after startTime.', [
          { field: 'endTime', issue: 'endTime must be after startTime' },
        ]);
      }

      await db.query(
        `UPDATE campus_events
         SET title = $2,
             description = $3,
             location = $4,
             start_time = $5,
             end_time = $6,
             updated_at = CURRENT_TIMESTAMP
         WHERE event_id = $1`,
        [
          eventId,
          req.body.title ?? curr.title,
          req.body.description ?? curr.description,
          req.body.location ?? curr.location,
          newStart,
          newEnd,
        ]
      );

      const updated = await db.query<{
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
        is_going: boolean;
      }>(
        `SELECT e.event_id, e.club_id, e.class_group_id, e.created_by,
                c.name AS club_name, c.logo_url AS club_logo_url,
                cg.title AS class_group_title,
                e.title, e.description, e.location, e.start_time, e.end_time,
                e.status, e.reviewed_by, e.review_note, e.reviewed_at, e.created_at,
                (SELECT COUNT(*)::text FROM event_rsvps r WHERE r.event_id = e.event_id) AS going_count,
                EXISTS (
                  SELECT 1 FROM event_rsvps r2
                  WHERE r2.event_id = e.event_id AND r2.user_id = $2
                ) AS is_going
         FROM campus_events e
         LEFT JOIN clubs c ON c.club_id = e.club_id
         LEFT JOIN class_group cg ON cg.group_id = e.class_group_id
         WHERE e.event_id = $1`,
        [eventId, userId]
      );

      return sendSuccess(res, formatEventRow(updated.rows[0]));
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/events/:eventId
router.delete(
  '/:eventId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = req.params;
      const existing = await db.query<{
        event_id: string;
        club_id: string | null;
        created_by: string | null;
      }>('SELECT event_id, club_id, created_by FROM campus_events WHERE event_id = $1', [
        eventId,
      ]);
      if (existing.rowCount === 0) {
        throw new NotFoundError('Campus event not found.');
      }

      const evRow = existing.rows[0];
      const allowed = evRow.club_id
        ? await canManageClub(evRow.club_id, req.user!.userId, req.user!.role)
        : evRow.created_by === req.user!.userId || req.user!.role === 'ADMIN';
      if (!allowed) {
        throw new ForbiddenError(
          'You do not have permission to delete this event.'
        );
      }

      await db.query('DELETE FROM campus_events WHERE event_id = $1', [
        eventId,
      ]);
      return sendSuccess(
        res,
        { eventId, deleted: true },
        200,
        'Event deleted successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/events/:eventId/going
router.post(
  '/:eventId/going',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = req.params;
      const userId = req.user!.userId;

      const eventCheck = await db.query<{ event_id: string; status: string }>(
        'SELECT event_id, status FROM campus_events WHERE event_id = $1',
        [eventId]
      );
      if (eventCheck.rowCount === 0) {
        throw new NotFoundError('Campus event not found.');
      }
      if (eventCheck.rows[0].status !== 'APPROVED') {
        throw new ConflictError(
          'You can only mark Going on approved campus events.'
        );
      }

      await db.query(
        `INSERT INTO event_rsvps (event_id, user_id, status)
         VALUES ($1, $2, 'GOING')
         ON CONFLICT (event_id, user_id) DO NOTHING`,
        [eventId, userId]
      );

      const countRes = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM event_rsvps WHERE event_id = $1',
        [eventId]
      );

      return sendSuccess(
        res,
        {
          eventId,
          isGoing: true,
          goingCount: Number(countRes.rows[0]?.count ?? 0),
        },
        200,
        'Marked as Going.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/events/:eventId/going
router.delete(
  '/:eventId/going',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = req.params;
      const userId = req.user!.userId;

      const eventCheck = await db.query<{ event_id: string; status: string }>(
        'SELECT event_id, status FROM campus_events WHERE event_id = $1',
        [eventId]
      );
      if (eventCheck.rowCount === 0) {
        throw new NotFoundError('Campus event not found.');
      }
      if (eventCheck.rows[0].status !== 'APPROVED') {
        throw new ConflictError(
          'You can only mark Going on approved campus events.'
        );
      }

      await db.query(
        'DELETE FROM event_rsvps WHERE event_id = $1 AND user_id = $2',
        [eventId, userId]
      );

      const countRes = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM event_rsvps WHERE event_id = $1',
        [eventId]
      );

      return sendSuccess(
        res,
        {
          eventId,
          isGoing: false,
          goingCount: Number(countRes.rows[0]?.count ?? 0),
        },
        200,
        'Removed from Going.'
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;

