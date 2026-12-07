import { Router, Request, Response, NextFunction } from 'express';
import { EventEmitter } from 'events';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { authenticate } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { sendCreated, sendSuccess } from '../../utils/response.js';

const router = Router();
const chatBus = new EventEmitter();
chatBus.setMaxListeners(0);

const uuidSchema = z.string().uuid('Room ID must be a valid UUID');

const sendMessageSchema = z.object({
  content: z
    .string({ required_error: 'Message content is required' })
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message cannot exceed 4000 characters'),
});

type DbRoomType = 'COURSE' | 'CLUB';

interface RoomInfo {
  roomType: 'course' | 'club';
  dbRoomType: DbRoomType;
  roomId: string;
  title: string;
  subtitle: string;
  membersCount: number;
}

function parseRoomParams(req: Request): {
  roomType: 'course' | 'club';
  dbRoomType: DbRoomType;
  roomId: string;
} {
  const rawType = String(req.params.roomType || '')
    .trim()
    .toLowerCase();
  if (rawType !== 'course' && rawType !== 'club') {
    throw new ValidationError('Invalid chat room type. Must be course or club.', [
      { field: 'roomType', issue: 'Must be course or club' },
    ]);
  }

  const parsedId = uuidSchema.safeParse(req.params.roomId);
  if (!parsedId.success) {
    throw new ValidationError('Invalid roomId parameter.', [
      { field: 'roomId', issue: 'roomId must be a valid UUID' },
    ]);
  }

  return {
    roomType: rawType,
    dbRoomType: rawType === 'course' ? 'COURSE' : 'CLUB',
    roomId: parsedId.data,
  };
}

async function verifyRoomAccess(
  roomType: 'course' | 'club',
  dbRoomType: DbRoomType,
  roomId: string,
  userId: string
): Promise<RoomInfo> {
  if (dbRoomType === 'COURSE') {
    const groupRes = await db.query<{
      group_id: string;
      title: string;
      semester: string;
      course_code: string;
      course_name: string;
      members_count: string;
    }>(
      `SELECT cg.group_id, cg.title, cg.semester,
              c.course_code, c.course_name,
              (SELECT COUNT(*)::text FROM class_group_members m WHERE m.group_id = cg.group_id) AS members_count
       FROM class_group cg
       INNER JOIN courses c ON c.course_id = cg.course_id
       WHERE cg.group_id = $1`,
      [roomId]
    );

    if (groupRes.rowCount === 0) {
      throw new NotFoundError('Course group not found.');
    }

    const memberCheck = await db.query(
      `SELECT membership_id FROM class_group_members
       WHERE group_id = $1 AND user_id = $2`,
      [roomId, userId]
    );
    if (memberCheck.rowCount === 0) {
      throw new ForbiddenError(
        'Only enrolled students can access this course chat. Join the course group first.',
        'NOT_ENROLLED'
      );
    }

    const g = groupRes.rows[0];
    return {
      roomType,
      dbRoomType,
      roomId: g.group_id,
      title: g.title,
      subtitle: `${g.course_code} · ${g.semester}`,
      membersCount: Number(g.members_count ?? 0),
    };
  }

  const clubRes = await db.query<{
    club_id: string;
    name: string;
    category: string;
    members_count: string;
  }>(
    `SELECT c.club_id, c.name, c.category,
            (SELECT COUNT(*)::text FROM club_members m WHERE m.club_id = c.club_id AND m.status = 'ACTIVE') AS members_count
     FROM clubs c
     WHERE c.club_id = $1`,
    [roomId]
  );

  if (clubRes.rowCount === 0) {
    throw new NotFoundError('Club not found.');
  }

  const memberCheck = await db.query(
    `SELECT membership_id FROM club_members
     WHERE club_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
    [roomId, userId]
  );
  if (memberCheck.rowCount === 0) {
    throw new ForbiddenError(
      'Only active club members can access this club chat.',
      'NOT_CLUB_MEMBER'
    );
  }

  const c = clubRes.rows[0];
  return {
    roomType,
    dbRoomType,
    roomId: c.club_id,
    title: c.name,
    subtitle: c.category || 'Student Club',
    membersCount: Number(c.members_count ?? 0),
  };
}

// GET /api/v1/chats/:roomType/:roomId/messages
router.get(
  '/:roomType/:roomId/messages',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const userId = req.user!.userId;
      const room = await verifyRoomAccess(roomType, dbRoomType, roomId, userId);

      const listRes = await db.query<{
        message_id: string;
        room_type: DbRoomType;
        room_id: string;
        sender_id: string;
        content: string;
        created_at: Date | string;
        full_name: string;
        username: string;
        avatar_url: string | null;
        role: string;
      }>(
        `SELECT m.message_id, m.room_type, m.room_id, m.sender_id, m.content, m.created_at,
                pr.full_name, pr.username, pr.avatar_url, u.role
         FROM chat_messages m
         INNER JOIN users u ON u.user_id = m.sender_id
         INNER JOIN profiles pr ON pr.user_id = m.sender_id
         WHERE m.room_type = $1 AND m.room_id = $2
         ORDER BY m.created_at ASC
         LIMIT 200`,
        [dbRoomType, roomId]
      );

      const messages = listRes.rows.map((m) => ({
        messageId: m.message_id,
        roomType,
        roomId: m.room_id,
        senderId: m.sender_id,
        sender: {
          userId: m.sender_id,
          fullName: m.full_name,
          username: m.username,
          avatarUrl: m.avatar_url,
          role: m.role,
        },
        content: m.content,
        createdAt: new Date(m.created_at).toISOString(),
      }));

      return sendSuccess(res, {
        room: {
          roomType: room.roomType,
          roomId: room.roomId,
          title: room.title,
          subtitle: room.subtitle,
          membersCount: room.membersCount,
        },
        messages,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/chats/:roomType/:roomId/messages
router.post(
  '/:roomType/:roomId/messages',
  authenticate,
  validate({ body: sendMessageSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const userId = req.user!.userId;
      await verifyRoomAccess(roomType, dbRoomType, roomId, userId);

      const { content } = req.body;

      const inserted = await db.query<{
        message_id: string;
        room_type: DbRoomType;
        room_id: string;
        sender_id: string;
        content: string;
        created_at: Date | string;
      }>(
        `INSERT INTO chat_messages (room_type, room_id, sender_id, content)
         VALUES ($1, $2, $3, $4)
         RETURNING message_id, room_type, room_id, sender_id, content, created_at`,
        [dbRoomType, roomId, userId, content]
      );

      const m = inserted.rows[0];
      const senderRes = await db.query<{
        full_name: string;
        username: string;
        avatar_url: string | null;
        role: string;
      }>(
        `SELECT pr.full_name, pr.username, pr.avatar_url, u.role
         FROM profiles pr
         INNER JOIN users u ON u.user_id = pr.user_id
         WHERE pr.user_id = $1`,
        [userId]
      );
      const s = senderRes.rows[0];

      const formatted = {
        messageId: m.message_id,
        roomType,
        roomId: m.room_id,
        senderId: m.sender_id,
        sender: {
          userId: m.sender_id,
          fullName: s?.full_name || 'Student',
          username: s?.username || 'student',
          avatarUrl: s?.avatar_url || null,
          role: s?.role || req.user!.role,
        },
        content: m.content,
        createdAt: new Date(m.created_at).toISOString(),
      };

      chatBus.emit(`${dbRoomType}:${roomId}`, formatted);

      return sendCreated(res, formatted, 'Message sent.');
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/chats/:roomType/:roomId/stream (Server-Sent Events for real-time delivery)
router.get(
  '/:roomType/:roomId/stream',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const userId = req.user!.userId;
      await verifyRoomAccess(roomType, dbRoomType, roomId, userId);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const channel = `${dbRoomType}:${roomId}`;
      const onMessage = (msg: unknown) => {
        res.write(`event: message\ndata: ${JSON.stringify(msg)}\n\n`);
      };

      res.write(
        `event: connected\ndata: ${JSON.stringify({ roomType, roomId })}\n\n`
      );
      chatBus.on(channel, onMessage);

      const heartbeat = setInterval(() => {
        res.write(': heartbeat\n\n');
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        chatBus.off(channel, onMessage);
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
