import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import {
  authenticate,
  authorize,
  requireCanWrite,
} from '../../middlewares/auth.js';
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
  sendCreated,
  sendPaginated,
  sendSuccess,
} from '../../utils/response.js';
import { isActiveClubMemberOrAdmin } from '../uploads/uploads.routes.js';
import { evaluateWatchlistText } from '../moderation/watchlist.service.js';
import { safeHttpUrlSchema } from '../../utils/url.js';

const router = Router();
const chatBus = new EventEmitter();
chatBus.setMaxListeners(0);

export function disconnectUserFromChats(userId: string) {
  chatBus.emit(`force-disconnect:${userId}`);
}

export function broadcastChatMessageDeleted(
  dbRoomType: 'COURSE' | 'CLUB',
  roomId: string,
  messageId: string
) {
  chatBus.emit(`${dbRoomType}:${roomId}:deleted`, { messageId });
}

const uuidSchema = z.string().uuid('Room ID must be a valid UUID');

const chatAttachmentSchema = z.object({
  type: z.enum(['IMAGE', 'DOCUMENT']),
  url: safeHttpUrlSchema('Attachment URL must be a valid HTTP or HTTPS URL', 1000),
  name: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().max(150).optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  uploadId: z.string().uuid().optional(),
});

const adminDeleteChatMessageSchema = z
  .object({
    reason: z.string().trim().min(2).max(500).optional(),
  })
  .default({});

const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .max(4000, 'Message cannot exceed 4000 characters')
      .optional()
      .default(''),
    attachments: z.array(chatAttachmentSchema).max(5).default([]),
  })
  .refine(
    (data) => data.content.length > 0 || data.attachments.length > 0,
    { message: 'Message must contain text or at least one file attachment.' }
  );

type ChatAttachmentInput = z.infer<typeof chatAttachmentSchema>;
type StoredChatAttachment = ChatAttachmentInput & {
  fileId?: string;
  visibility?: 'PUBLIC' | 'CLUB_PRIVATE';
};

function inferChatMimeType(att: ChatAttachmentInput): string {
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

function parseAttachmentsColumn(raw: unknown): StoredChatAttachment[] {
  if (Array.isArray(raw)) return raw as StoredChatAttachment[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as StoredChatAttachment[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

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
  userId: string,
  userRole: string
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

  const allowed = await isActiveClubMemberOrAdmin(roomId, userId, userRole);
  if (!allowed) {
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

// GET /api/v1/chats/club/:roomId/files (Private club chat files - active members & admin only)
router.get(
  '/club/:roomId/files',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.roomId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid roomId parameter.', [
          { field: 'roomId', issue: 'roomId must be a valid UUID' },
        ]);
      }
      const clubId = parsedId.data;
      await verifyRoomAccess(
        'club',
        'CLUB',
        clubId,
        req.user!.userId,
        req.user!.role
      );

      const { page, limit, offset } = parsePaginationParams(
        req.query as Record<string, unknown>,
        50
      );
      const search = (req.query.search as string | undefined)?.trim();
      const type = ((req.query.type as string | undefined) || 'all')
        .trim()
        .toLowerCase();

      const conditions: string[] = [
        'f.club_id = $1',
        "f.source = 'CHAT'",
        "f.visibility = 'CLUB_PRIVATE'",
        'cm.message_id IS NOT NULL',
        'cm.is_deleted = FALSE',
      ];
      if (req.user!.role !== 'ADMIN') {
        conditions.push('cm.is_quarantined = FALSE');
      }
      const params: unknown[] = [clubId];

      if (type === 'pdf') {
        conditions.push(
          `(f.mime_type = 'application/pdf' OR LOWER(f.file_name) LIKE '%.pdf')`
        );
      } else if (type === 'image') {
        conditions.push(`f.attachment_type = 'IMAGE'`);
      } else if (type === 'document') {
        conditions.push(`f.attachment_type = 'DOCUMENT'`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(f.file_name ILIKE $${params.length} OR f.mime_type ILIKE $${params.length} OR pr.full_name ILIKE $${params.length})`
        );
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM club_files f
         INNER JOIN chat_messages cm ON cm.message_id = f.chat_message_id
         INNER JOIN profiles pr ON pr.user_id = f.uploaded_by
         ${whereSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.count ?? 0);

      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const listRes = await db.query<{
        file_id: string;
        club_id: string;
        chat_message_id: string;
        upload_id: string | null;
        file_name: string;
        file_url: string;
        mime_type: string;
        attachment_type: 'IMAGE' | 'DOCUMENT';
        size_bytes: string | number;
        created_at: Date | string;
        uploaded_by: string;
        uploader_full_name: string;
        uploader_username: string;
        uploader_avatar_url: string | null;
        uploader_department_code: string | null;
        message_content: string;
      }>(
        `SELECT f.file_id, f.club_id, f.chat_message_id, f.upload_id,
                f.file_name, f.file_url, f.mime_type, f.attachment_type,
                f.size_bytes, f.created_at, f.uploaded_by,
                pr.full_name AS uploader_full_name,
                pr.username AS uploader_username,
                pr.avatar_url AS uploader_avatar_url,
                d.code AS uploader_department_code,
                cm.content AS message_content
         FROM club_files f
         INNER JOIN chat_messages cm ON cm.message_id = f.chat_message_id
         INNER JOIN profiles pr ON pr.user_id = f.uploaded_by
         LEFT JOIN departments d ON d.department_id = pr.department_id
         ${whereSql}
         ORDER BY f.created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      );

      const files = listRes.rows.map((f) => {
        const downloadUrl = `${env.publicBaseUrl}${env.apiPrefix}/clubs/${f.club_id}/files/${f.file_id}/download`;
        return {
          fileId: f.file_id,
          clubId: f.club_id,
          postId: null,
          chatMessageId: f.chat_message_id,
          uploadId: f.upload_id,
          source: 'CHAT' as const,
          visibility: 'CLUB_PRIVATE' as const,
          fileName: f.file_name,
          fileUrl: downloadUrl,
          downloadUrl,
          mimeType: f.mime_type,
          attachmentType: f.attachment_type,
          sizeBytes: Number(f.size_bytes ?? 0),
          uploadedAt: new Date(f.created_at).toISOString(),
          uploader: {
            userId: f.uploaded_by,
            fullName: f.uploader_full_name,
            username: f.uploader_username,
            avatarUrl: f.uploader_avatar_url,
            departmentCode: f.uploader_department_code,
          },
          postPreview: (f.message_content || '').slice(0, 140),
        };
      });

      return sendPaginated(res, files, page, limit, totalCount);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/chats/:roomType/:roomId/messages
router.get(
  '/:roomType/:roomId/messages',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const userId = req.user!.userId;
      const room = await verifyRoomAccess(
        roomType,
        dbRoomType,
        roomId,
        userId,
        req.user!.role
      );

      const quarantineFilter =
        req.user!.role === 'ADMIN' ? '' : 'AND m.is_quarantined = FALSE';

      const listRes = await db.query<{
        message_id: string;
        room_type: DbRoomType;
        room_id: string;
        sender_id: string;
        content: string;
        attachments: unknown;
        created_at: Date | string;
        full_name: string;
        username: string;
        avatar_url: string | null;
        department_code: string | null;
        role: string;
      }>(
        `SELECT * FROM (
           SELECT m.message_id, m.room_type, m.room_id, m.sender_id, m.content,
                  m.attachments, m.created_at,
                  pr.full_name, pr.username, pr.avatar_url,
                  d.code AS department_code, u.role
           FROM chat_messages m
           INNER JOIN users u ON u.user_id = m.sender_id
           INNER JOIN profiles pr ON pr.user_id = m.sender_id
           LEFT JOIN departments d ON d.department_id = pr.department_id
           WHERE m.room_type = $1 AND m.room_id = $2 AND m.is_deleted = FALSE ${quarantineFilter}
           ORDER BY m.created_at DESC
           LIMIT 200
         ) recent
         ORDER BY recent.created_at ASC`,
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
          departmentCode: m.department_code,
          role: m.role,
        },
        content: m.content,
        attachments: parseAttachmentsColumn(m.attachments),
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
  requireCanWrite,
  validate({ body: sendMessageSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const userId = req.user!.userId;
      await verifyRoomAccess(
        roomType,
        dbRoomType,
        roomId,
        userId,
        req.user!.role
      );

      const { content = '', attachments = [] } = req.body as {
        content: string;
        attachments: ChatAttachmentInput[];
      };

      const inserted = await db.query<{
        message_id: string;
        room_type: DbRoomType;
        room_id: string;
        sender_id: string;
        content: string;
        attachments: unknown;
        created_at: Date | string;
      }>(
        `INSERT INTO chat_messages (room_type, room_id, sender_id, content, attachments)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING message_id, room_type, room_id, sender_id, content, attachments, created_at`,
        [dbRoomType, roomId, userId, content, JSON.stringify(attachments)]
      );

      const m = inserted.rows[0];
      let finalAttachments: StoredChatAttachment[] = attachments;

      if (dbRoomType === 'CLUB' && attachments.length > 0) {
        const storedList: StoredChatAttachment[] = [];
        for (const att of attachments) {
          let resolvedUploadId: string | null = att.uploadId ?? null;

          const ticketLookup = await db.runAsSystem(async () => {
            if (resolvedUploadId) {
              return db.query<{
                upload_id: string;
                user_id: string;
                category: string;
                stored_name: string;
                club_id: string | null;
                visibility: 'PUBLIC' | 'CLUB_PRIVATE';
              }>(
                `SELECT upload_id, user_id, category, stored_name, club_id, visibility
                 FROM upload_tickets
                 WHERE upload_id = $1`,
                [resolvedUploadId]
              );
            }
            return db.query<{
              upload_id: string;
              user_id: string;
              category: string;
              stored_name: string;
              club_id: string | null;
              visibility: 'PUBLIC' | 'CLUB_PRIVATE';
            }>(
              `SELECT upload_id, user_id, category, stored_name, club_id, visibility
               FROM upload_tickets
               WHERE public_url = $1
               ORDER BY created_at DESC
               LIMIT 1`,
              [att.url]
            );
          });

          if (ticketLookup.rowCount > 0) {
            const tk = ticketLookup.rows[0];
            if (tk.user_id !== userId && req.user!.role !== 'ADMIN') {
              throw new ForbiddenError(
                'You cannot attach an upload owned by another user.',
                'UPLOAD_FORBIDDEN'
              );
            }
            if (tk.club_id && tk.club_id !== roomId) {
              throw new ForbiddenError(
                'This file belongs to a different club.',
                'CLUB_FILE_FORBIDDEN'
              );
            }
            if (
              tk.visibility === 'PUBLIC' &&
              tk.category !== 'club_chat' &&
              tk.category !== 'attachment'
            ) {
              throw new ForbiddenError(
                'This upload category cannot be attached to private club chat.',
                'CLUB_FILE_FORBIDDEN'
              );
            }
            resolvedUploadId = tk.upload_id;
            if (tk.visibility !== 'CLUB_PRIVATE' || tk.club_id !== roomId) {
              const privatePath = `club_chat/${roomId}/${path.basename(tk.stored_name)}`;
              const privateUrl = `${env.publicBaseUrl}${env.apiPrefix}/uploads/private/${tk.upload_id}`;
              await db.runAsSystem(() =>
                db.query(
                  `UPDATE upload_tickets
                   SET visibility = 'CLUB_PRIVATE',
                       club_id = $2,
                       storage_path = $3,
                       public_url = $4
                   WHERE upload_id = $1`,
                  [tk.upload_id, roomId, privatePath, privateUrl]
                )
              );
              // Defensively move any local file out of the public folder
              const oldLocal = path.join(
                env.uploadStorageDir,
                tk.category,
                path.basename(tk.stored_name)
              );
              if (fs.existsSync(oldLocal) && fs.statSync(oldLocal).isFile()) {
                const newDir = path.join(
                  env.uploadStorageDir,
                  '_private',
                  'club_chat',
                  roomId
                );
                fs.mkdirSync(newDir, { recursive: true });
                fs.renameSync(
                  oldLocal,
                  path.join(newDir, path.basename(tk.stored_name))
                );
              }
            }
          }

          const fileId = crypto.randomUUID();
          const protectedDownloadUrl = `${env.publicBaseUrl}${env.apiPrefix}/clubs/${roomId}/files/${fileId}/download`;

          await db.query(
            `INSERT INTO club_files (
               file_id, club_id, post_id, chat_message_id, upload_id,
               uploaded_by, source, visibility,
               file_name, file_url, mime_type, attachment_type, size_bytes
             ) VALUES ($1, $2, NULL, $3, $4, $5, 'CHAT', 'CLUB_PRIVATE', $6, $7, $8, $9, $10)`,
            [
              fileId,
              roomId,
              m.message_id,
              resolvedUploadId,
              userId,
              att.name,
              protectedDownloadUrl,
              inferChatMimeType(att),
              att.type,
              att.sizeBytes ?? 0,
            ]
          );

          storedList.push({
            ...att,
            fileId,
            uploadId: resolvedUploadId ?? undefined,
            url: protectedDownloadUrl,
            visibility: 'CLUB_PRIVATE',
          });
        }

        finalAttachments = storedList;
        await db.query(
          `UPDATE chat_messages
           SET attachments = $2::jsonb
           WHERE message_id = $1`,
          [m.message_id, JSON.stringify(finalAttachments)]
        );
      }

      const senderRes = await db.query<{
        full_name: string;
        username: string;
        avatar_url: string | null;
        department_code: string | null;
        role: string;
      }>(
        `SELECT pr.full_name, pr.username, pr.avatar_url, d.code AS department_code, u.role
         FROM profiles pr
         INNER JOIN users u ON u.user_id = pr.user_id
         LEFT JOIN departments d ON d.department_id = pr.department_id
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
          departmentCode: s?.department_code || null,
          role: s?.role || req.user!.role,
        },
        content: m.content,
        attachments: finalAttachments,
        createdAt: new Date(m.created_at).toISOString(),
      };

      const watchRes = await evaluateWatchlistText({
        content,
        targetType: 'CHAT',
        authorId: userId,
        authorRole: req.user!.role,
        messageId: m.message_id,
        roomType: dbRoomType,
        roomId,
      });

      if (!watchRes.quarantined) {
        chatBus.emit(`${dbRoomType}:${roomId}`, formatted);
      }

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
      await verifyRoomAccess(
        roomType,
        dbRoomType,
        roomId,
        userId,
        req.user!.role
      );

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const channel = `${dbRoomType}:${roomId}`;
      const deleteChannel = `${dbRoomType}:${roomId}:deleted`;
      const kickChannel = `force-disconnect:${userId}`;

      const onMessage = (msg: unknown) => {
        res.write(`event: message\ndata: ${JSON.stringify(msg)}\n\n`);
      };
      const onDeleted = (payload: unknown) => {
        res.write(`event: message_deleted\ndata: ${JSON.stringify(payload)}\n\n`);
      };
      const onKick = () => {
        res.write(
          `event: force_disconnect\ndata: ${JSON.stringify({ reason: 'Account status updated' })}\n\n`
        );
        cleanup();
        res.end();
      };

      res.write(
        `event: connected\ndata: ${JSON.stringify({ roomType, roomId })}\n\n`
      );
      chatBus.on(channel, onMessage);
      chatBus.on(deleteChannel, onDeleted);
      chatBus.on(kickChannel, onKick);

      const heartbeat = setInterval(() => {
        res.write(': heartbeat\n\n');
      }, 25000);

      const cleanup = () => {
        clearInterval(heartbeat);
        chatBus.off(channel, onMessage);
        chatBus.off(deleteChannel, onDeleted);
        chatBus.off(kickChannel, onKick);
      };

      req.on('close', cleanup);
    } catch (err) {
      next(err);
    }
  }
);

const reportChatMessageSchema = z.object({
  reason: z.string().trim().min(2, 'Reason is required').max(150),
  description: z.string().trim().max(2000).optional().nullable(),
});

// POST /api/v1/chats/:roomType/:roomId/messages/:messageId/report
router.post(
  '/:roomType/:roomId/messages/:messageId/report',
  authenticate,
  validate({ body: reportChatMessageSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const userId = req.user!.userId;
      const parsedMessageId = z
        .string()
        .uuid('messageId must be a valid UUID')
        .safeParse(req.params.messageId);
      if (!parsedMessageId.success) {
        throw new ValidationError('Invalid messageId parameter.', [
          { field: 'messageId', issue: 'messageId must be a valid UUID' },
        ]);
      }
      const messageId = parsedMessageId.data;

      await verifyRoomAccess(
        roomType,
        dbRoomType,
        roomId,
        userId,
        req.user!.role
      );

      const msgRes = await db.query<{
        message_id: string;
        sender_id: string;
        is_deleted: boolean;
      }>(
        `SELECT message_id, sender_id, is_deleted
         FROM chat_messages
         WHERE message_id = $1 AND room_type = $2 AND room_id = $3`,
        [messageId, dbRoomType, roomId]
      );

      if (msgRes.rowCount === 0 || msgRes.rows[0].is_deleted) {
        throw new NotFoundError('Chat message not found.');
      }

      const targetMsg = msgRes.rows[0];
      if (targetMsg.sender_id === userId) {
        throw new BadRequestError('You cannot report your own chat message.');
      }

      const dupCheck = await db.query(
        `SELECT report_id FROM chat_reports
         WHERE message_id = $1 AND reported_by = $2 AND status = 'PENDING'`,
        [messageId, userId]
      );
      if (dupCheck.rowCount > 0) {
        throw new ConflictError(
          'You have already reported this message and it is pending moderator review.'
        );
      }

      const { reason, description } = req.body;
      const inserted = await db.query<{
        report_id: string;
        message_id: string;
        status: string;
        reported_at: Date | string;
      }>(
        `INSERT INTO chat_reports (
           message_id, room_type, room_id, reported_by, offender_id, reason, description, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
         RETURNING report_id, message_id, status, reported_at`,
        [
          messageId,
          dbRoomType,
          roomId,
          userId,
          targetMsg.sender_id,
          reason,
          description ?? null,
        ]
      );

      const r = inserted.rows[0];

      // Auto-quarantine message if >= 3 unique reporters flag it
      const repCountRes = await db.runAsSystem(() =>
        db.query<{ count: string }>(
          `SELECT COUNT(DISTINCT reported_by)::text AS count
           FROM chat_reports
           WHERE message_id = $1 AND status = 'PENDING'`,
          [messageId]
        )
      );
      let autoQuarantined = false;
      if (Number(repCountRes.rows[0]?.count ?? 0) >= 3) {
        const qRes = await db.runAsSystem(() =>
          db.query(
            `UPDATE chat_messages
             SET is_quarantined = TRUE,
                 quarantined_at = CURRENT_TIMESTAMP
             WHERE message_id = $1 AND is_quarantined = FALSE AND is_deleted = FALSE`,
            [messageId]
          )
        );
        if (qRes.rowCount > 0) {
          autoQuarantined = true;
          broadcastChatMessageDeleted(dbRoomType, roomId, messageId);
        }
      }

      return sendCreated(
        res,
        {
          reportId: r.report_id,
          messageId: r.message_id,
          roomType,
          roomId,
          reason,
          description: description ?? null,
          status: r.status,
          autoQuarantined,
          reportedAt: new Date(r.reported_at).toISOString(),
        },
        'Chat message reported to campus moderators.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/chats/:roomType/:roomId/messages/:messageId (Admin inline delete)
router.delete(
  '/:roomType/:roomId/messages/:messageId',
  authenticate,
  authorize('ADMIN'),
  validate({ body: adminDeleteChatMessageSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomType, dbRoomType, roomId } = parseRoomParams(req);
      const adminId = req.user!.userId;
      const parsedMessageId = z
        .string()
        .uuid('messageId must be a valid UUID')
        .safeParse(req.params.messageId);
      if (!parsedMessageId.success) {
        throw new ValidationError('Invalid messageId parameter.', [
          { field: 'messageId', issue: 'messageId must be a valid UUID' },
        ]);
      }
      const messageId = parsedMessageId.data;
      const reason =
        (req.body?.reason || '').trim() ||
        'Deleted by campus administrator from live chat';

      const msgRes = await db.query<{
        message_id: string;
        sender_id: string;
        is_deleted: boolean;
      }>(
        `SELECT message_id, sender_id, is_deleted
         FROM chat_messages
         WHERE message_id = $1 AND room_type = $2 AND room_id = $3`,
        [messageId, dbRoomType, roomId]
      );

      if (msgRes.rowCount === 0 || msgRes.rows[0].is_deleted) {
        throw new NotFoundError('Chat message not found.');
      }

      await db.runAsSystem(async () => {
        await db.query(
          `UPDATE chat_messages
           SET is_deleted = TRUE,
               is_quarantined = FALSE,
               deleted_at = CURRENT_TIMESTAMP,
               deleted_by = $2
           WHERE message_id = $1`,
          [messageId, adminId]
        );

        await db.query(
          `UPDATE chat_reports
           SET status = 'RESOLVED',
               reviewed_by = $1,
               reviewed_at = CURRENT_TIMESTAMP,
               resolution_action = 'DELETE_MESSAGE',
               review_note = $2
           WHERE message_id = $3 AND status = 'PENDING'`,
          [adminId, reason, messageId]
        );

        await db.query(
          `INSERT INTO admin_audit_logs (
             admin_id, action_type, target_type, target_id, action_details
           ) VALUES ($1, 'ADMIN_DELETE_CHAT_MESSAGE', 'CHAT_MESSAGE', $2, $3)`,
          [adminId, messageId, reason]
        );
      });

      broadcastChatMessageDeleted(dbRoomType, roomId, messageId);

      return sendSuccess(
        res,
        { messageId, roomType, roomId, deleted: true },
        200,
        'Chat message deleted by moderator.'
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
