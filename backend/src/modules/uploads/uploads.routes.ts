import express, { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import { authenticate } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.js';
import { sendCreated, sendSuccess } from '../../utils/response.js';

const router = Router();

export async function isActiveClubMemberOrAdmin(
  clubId: string,
  userId: string,
  userRole: string
): Promise<boolean> {
  if (userRole === 'ADMIN') return true;
  const memberRes = await db.query(
    `SELECT membership_id FROM club_members
     WHERE club_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
    [clubId, userId]
  );
  return memberRes.rowCount > 0;
}

function sanitizeHeaderFilename(name: string): string {
  const cleaned = path
    .basename(name || 'file')
    .replace(/[\r\n"]/g, '_')
    .trim();
  return cleaned || 'file';
}

function resolveSafeUploadPath(...segments: string[]): string | null {
  const baseDir = path.resolve(env.uploadStorageDir);
  const candidate = path.resolve(baseDir, ...segments);
  if (candidate !== baseDir && !candidate.startsWith(baseDir + path.sep)) {
    return null;
  }
  return candidate;
}

export async function serveStoredFile(
  res: Response,
  opts: {
    fileName: string;
    mimeType: string;
    storagePath?: string | null;
    storedName?: string | null;
    category?: string | null;
    clubId?: string | null;
    visibility?: 'PUBLIC' | 'CLUB_PRIVATE' | string;
    fileUrl?: string | null;
    download?: boolean;
  }
): Promise<void> {
  const isPrivate = opts.visibility === 'CLUB_PRIVATE';
  const safeStoredName = opts.storedName
    ? path.basename(opts.storedName)
    : null;
  const derivedStoragePath =
    opts.storagePath ||
    (isPrivate && opts.clubId && safeStoredName
      ? `club_chat/${opts.clubId}/${safeStoredName}`
      : opts.category && safeStoredName
        ? `${opts.category}/${safeStoredName}`
        : null);

  let buffer: Buffer | null = null;

  const supabaseAdmin = getSupabaseAdminClient();
  if (env.supabaseStorageBucket && supabaseAdmin && derivedStoragePath) {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(env.supabaseStorageBucket)
        .download(derivedStoragePath);
      if (!error && data) {
        buffer = Buffer.from(await data.arrayBuffer());
      }
    } catch {
      // Fall back to local disk storage below
    }
  }

  if (!buffer) {
    const candidates: (string | null)[] = [];
    if (isPrivate && opts.clubId && safeStoredName) {
      candidates.push(
        resolveSafeUploadPath('_private', 'club_chat', opts.clubId, safeStoredName)
      );
    }
    if (derivedStoragePath) {
      const normalized = derivedStoragePath.replace(/^\/+/, '');
      if (isPrivate) {
        candidates.push(resolveSafeUploadPath('_private', normalized));
      }
      candidates.push(resolveSafeUploadPath(normalized));
    }
    if (opts.category && safeStoredName) {
      candidates.push(resolveSafeUploadPath(opts.category, safeStoredName));
    }
    if (opts.fileUrl) {
      try {
        const parsed = new URL(opts.fileUrl, env.publicBaseUrl);
        if (parsed.pathname.startsWith('/uploads/')) {
          const rel = decodeURIComponent(
            parsed.pathname.slice('/uploads/'.length)
          ).replace(/^\/+/, '');
          candidates.push(resolveSafeUploadPath(rel));
        }
      } catch {
        // Ignore malformed URL
      }
    }

    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        buffer = await fs.promises.readFile(candidate);
        break;
      }
    }
  }

  if (!buffer) {
    throw new NotFoundError('File content is unavailable in storage.');
  }

  const safeName = sanitizeHeaderFilename(opts.fileName);
  const encodedName = encodeURIComponent(opts.fileName || safeName);
  const disposition = opts.download ? 'attachment' : 'inline';

  res.setHeader('Content-Type', opts.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodedName}`
  );
  if (isPrivate) {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  res.send(buffer);
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'application/zip',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.txt',
  '.zip',
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain',
  '.zip': 'application/zip',
};

const normalizeMime = (mime: string): string =>
  mime === 'image/jpg' ? 'image/jpeg' : mime;

function verifyMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.length < 4) return true;
  const normalized = normalizeMime(mime.toLowerCase());

  if (normalized === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (normalized === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (normalized === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (normalized === 'image/gif') {
    return buf.subarray(0, 4).toString('ascii') === 'GIF8';
  }
  if (normalized === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (
    normalized === 'application/zip' ||
    normalized ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    normalized ===
      'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    normalized ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  }
  return true;
}

function signUploadTicket(
  uploadId: string,
  userId: string,
  fileType: string,
  expiresAtMs: number
): string {
  const payload = `${uploadId}:${userId}:${fileType.toLowerCase()}:${expiresAtMs}`;
  return crypto
    .createHmac('sha256', env.jwtAccessSecret)
    .update(payload)
    .digest('hex');
}

function verifyUploadSignature(
  providedSignature: unknown,
  uploadId: string,
  userId: string,
  fileType: string,
  expiresAtMs: number
): boolean {
  if (typeof providedSignature !== 'string' || !providedSignature) {
    return false;
  }
  const expected = signUploadTicket(uploadId, userId, fileType, expiresAtMs);
  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

const presignedUrlSchema = z.object({
  fileName: z
    .string({ required_error: 'fileName is required' })
    .trim()
    .min(1, 'fileName is required')
    .max(255),
  fileType: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .default(''),
  category: z
    .enum([
      'avatar',
      'attachment',
      'proposal',
      'club_logo',
      'event_banner',
      'club_chat',
    ])
    .default('attachment'),
  clubId: z.string().uuid('clubId must be a valid UUID').optional(),
  sizeBytes: z.number().int().positive().optional(),
});

// POST /api/v1/uploads/presigned-url
router.post(
  '/presigned-url',
  authenticate,
  validate({ body: presignedUrlSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { fileName, fileType: rawFileType, category, clubId, sizeBytes } =
        req.body;

      let visibility: 'PUBLIC' | 'CLUB_PRIVATE' = 'PUBLIC';
      if (category === 'club_chat') {
        if (!clubId) {
          throw new ValidationError(
            'clubId is required when uploading to a private club chat.',
            [
              {
                field: 'clubId',
                issue: 'clubId is required for club_chat uploads',
              },
            ]
          );
        }

        const clubCheck = await db.query(
          'SELECT club_id FROM clubs WHERE club_id = $1',
          [clubId]
        );
        if (clubCheck.rowCount === 0) {
          throw new NotFoundError('Club not found.');
        }

        const allowed = await isActiveClubMemberOrAdmin(
          clubId,
          userId,
          req.user!.role
        );
        if (!allowed) {
          throw new ForbiddenError(
            'Only active club members and administrators can upload files to club chat.',
            'NOT_CLUB_MEMBER'
          );
        }

        visibility = 'CLUB_PRIVATE';
      }

      const ext = path.extname(fileName).toLowerCase();
      if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
        throw new ValidationError(
          `Unsupported file extension "${ext || 'none'}". Allowed: JPG, PNG, WEBP, PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, ZIP.`,
          [
            {
              field: 'fileName',
              issue: 'File extension is not permitted',
            },
          ]
        );
      }

      const inferredMime = EXTENSION_TO_MIME[ext];
      if (
        rawFileType &&
        rawFileType !== 'application/octet-stream' &&
        inferredMime &&
        normalizeMime(rawFileType) !== inferredMime
      ) {
        throw new ValidationError(
          `MIME type "${rawFileType}" does not match file extension "${ext}".`,
          [
            {
              field: 'fileType',
              issue: `Expected ${inferredMime} for ${ext} files`,
            },
          ]
        );
      }

      const fileType =
        !rawFileType || rawFileType === 'application/octet-stream'
          ? inferredMime || rawFileType
          : normalizeMime(rawFileType);

      if (!ALLOWED_MIME_TYPES.has(fileType)) {
        throw new ValidationError(`Unsupported MIME type "${fileType}".`, [
          {
            field: 'fileType',
            issue: 'File MIME type is not permitted',
          },
        ]);
      }

      if (sizeBytes && sizeBytes > env.uploadMaxSizeBytes) {
        throw new ValidationError(
          `File size exceeds maximum limit of ${Math.round(
            env.uploadMaxSizeBytes / (1024 * 1024)
          )}MB.`,
          [
            {
              field: 'sizeBytes',
              issue: `Maximum allowed file size is ${env.uploadMaxSizeBytes} bytes`,
            },
          ]
        );
      }

      const safeBaseName =
        path
          .basename(fileName, ext)
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 80) || 'file';
      const uniquePrefix = crypto.randomUUID().slice(0, 8);
      const uploadId = crypto.randomUUID();
      const storedName = `${uniquePrefix}-${safeBaseName}${ext}`;
      const storagePath =
        visibility === 'CLUB_PRIVATE' && clubId
          ? `club_chat/${clubId}/${storedName}`
          : `${category}/${storedName}`;
      const publicUrl =
        visibility === 'CLUB_PRIVATE'
          ? `${env.publicBaseUrl}${env.apiPrefix}/uploads/private/${uploadId}`
          : `${env.publicBaseUrl}/uploads/${category}/${storedName}`;
      const expiresAt = new Date(
        Date.now() + env.uploadPresignedExpiresSeconds * 1000
      );

      const inserted = await db.query<{
        upload_id: string;
        public_url: string;
        expires_at: Date | string;
      }>(
        `INSERT INTO upload_tickets (upload_id, user_id, file_name, stored_name, file_type, category, club_id, visibility, storage_path, size_bytes, public_url, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING upload_id, public_url, expires_at`,
        [
          uploadId,
          userId,
          fileName,
          storedName,
          fileType,
          category,
          clubId ?? null,
          visibility,
          storagePath,
          sizeBytes ?? null,
          publicUrl,
          expiresAt.toISOString(),
        ]
      );

      const ticket = inserted.rows[0];
      const signature = signUploadTicket(
        ticket.upload_id,
        userId,
        fileType,
        new Date(ticket.expires_at).getTime()
      );
      const uploadUrl = `${env.publicBaseUrl}${env.apiPrefix}/uploads/put/${ticket.upload_id}?signature=${signature}`;

      return sendCreated(res, {
        uploadId: ticket.upload_id,
        uploadUrl,
        publicUrl: ticket.public_url,
        fileUrl: ticket.public_url,
        fileType,
        fileName,
        visibility,
        method: 'PUT',
        expiresIn: env.uploadPresignedExpiresSeconds,
        headers: {
          'Content-Type': fileType,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/v1/uploads/put/:uploadId
router.put(
  '/put/:uploadId',
  express.raw({ type: '*/*', limit: env.uploadMaxSizeBytes }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { uploadId } = req.params;

      const ticketRes = await db.query<{
        upload_id: string;
        user_id: string;
        stored_name: string;
        category: string;
        club_id: string | null;
        visibility: 'PUBLIC' | 'CLUB_PRIVATE';
        storage_path: string | null;
        file_type: string;
        size_bytes: number | null;
        public_url: string;
        is_uploaded: boolean;
        expires_at: Date | string;
      }>(
        `SELECT upload_id, user_id, stored_name, category, club_id, visibility, storage_path,
                file_type, size_bytes, public_url, is_uploaded, expires_at
         FROM upload_tickets
         WHERE upload_id = $1`,
        [uploadId]
      );

      if (ticketRes.rowCount === 0) {
        throw new NotFoundError('Upload ticket not found.');
      }

      const ticket = ticketRes.rows[0];
      const expiresAtMs = new Date(ticket.expires_at).getTime();

      if (
        !verifyUploadSignature(
          req.query.signature,
          ticket.upload_id,
          ticket.user_id,
          ticket.file_type,
          expiresAtMs
        )
      ) {
        throw new UnauthorizedError(
          'Missing or invalid upload signature.',
          'INVALID_UPLOAD_SIGNATURE'
        );
      }

      if (ticket.is_uploaded) {
        throw new ConflictError(
          'This upload ticket has already been used.',
          undefined,
          'UPLOAD_ALREADY_COMPLETED'
        );
      }

      if (expiresAtMs < Date.now()) {
        throw new BadRequestError(
          'Presigned upload URL has expired.',
          undefined,
          'UPLOAD_EXPIRED'
        );
      }

      const rawContentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (
        !rawContentType ||
        (rawContentType !== 'application/octet-stream' &&
          normalizeMime(rawContentType) !==
            normalizeMime(ticket.file_type.toLowerCase()))
      ) {
        throw new ValidationError(
          'Content-Type header does not match the upload ticket fileType.',
          [{ field: 'content-type', issue: `Expected ${ticket.file_type}` }]
        );
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new BadRequestError('Upload body must be non-empty binary data.');
      }

      const bodyBuffer = req.body;
      if (bodyBuffer.length > env.uploadMaxSizeBytes) {
        throw new ValidationError(
          `Uploaded file exceeds maximum limit of ${env.uploadMaxSizeBytes} bytes.`
        );
      }

      if (ticket.size_bytes && bodyBuffer.length > ticket.size_bytes) {
        throw new ValidationError(
          'Uploaded file exceeds declared sizeBytes.',
          [
            {
              field: 'sizeBytes',
              issue: `Maximum declared size is ${ticket.size_bytes} bytes`,
            },
          ]
        );
      }

      if (!verifyMagicBytes(ticket.file_type, bodyBuffer)) {
        throw new ValidationError(
          'File content does not match the declared file type signature.',
          [
            {
              field: 'file',
              issue: `Uploaded bytes do not match ${ticket.file_type}`,
            },
          ]
        );
      }

      const isPrivate = ticket.visibility === 'CLUB_PRIVATE';
      const writeLocalFile = () => {
        const targetDir = isPrivate
          ? path.join(
              env.uploadStorageDir,
              '_private',
              'club_chat',
              ticket.club_id || 'unknown'
            )
          : path.join(env.uploadStorageDir, ticket.category);
        fs.mkdirSync(targetDir, { recursive: true });
        const targetPath = path.join(
          targetDir,
          path.basename(ticket.stored_name)
        );
        fs.writeFileSync(targetPath, bodyBuffer);
      };

      let finalPublicUrl = ticket.public_url;
      const supabaseAdmin = getSupabaseAdminClient();
      if (env.supabaseStorageBucket && supabaseAdmin) {
        const storagePath =
          ticket.storage_path ||
          (isPrivate && ticket.club_id
            ? `club_chat/${ticket.club_id}/${path.basename(ticket.stored_name)}`
            : `${ticket.category}/${path.basename(ticket.stored_name)}`);
        const { error: storageErr } = await supabaseAdmin.storage
          .from(env.supabaseStorageBucket)
          .upload(storagePath, bodyBuffer, {
            contentType: ticket.file_type,
            upsert: false,
          });
        if (!storageErr) {
          if (!isPrivate) {
            const { data: pub } = supabaseAdmin.storage
              .from(env.supabaseStorageBucket)
              .getPublicUrl(storagePath);
            if (pub?.publicUrl) {
              finalPublicUrl = pub.publicUrl;
            }
          }
        } else {
          // Fallback to local disk if Supabase Storage bucket upload fails
          writeLocalFile();
        }
      } else {
        writeLocalFile();
      }

      await db.query(
        `UPDATE upload_tickets
         SET is_uploaded = TRUE, size_bytes = $2, public_url = $3
         WHERE upload_id = $1`,
        [uploadId, bodyBuffer.length, finalPublicUrl]
      );

      return sendSuccess(
        res,
        {
          uploadId: ticket.upload_id,
          publicUrl: finalPublicUrl,
          fileUrl: finalPublicUrl,
          fileType: ticket.file_type,
          visibility: ticket.visibility,
          sizeBytes: bodyBuffer.length,
        },
        200,
        'File uploaded successfully.'
      );
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/uploads/private/:uploadId (Protected download/preview for private club chat uploads)
router.get(
  '/private/:uploadId',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedId = z.string().uuid().safeParse(req.params.uploadId);
      if (!parsedId.success) {
        throw new NotFoundError('Uploaded file not found.');
      }
      const uploadId = parsedId.data;
      const ticketRes = await db.runAsSystem(() =>
        db.query<{
          upload_id: string;
          user_id: string;
          file_name: string;
          stored_name: string;
          file_type: string;
          category: string;
          club_id: string | null;
          visibility: 'PUBLIC' | 'CLUB_PRIVATE';
          storage_path: string | null;
          public_url: string;
          is_uploaded: boolean;
        }>(
          `SELECT upload_id, user_id, file_name, stored_name, file_type, category,
                  club_id, visibility, storage_path, public_url, is_uploaded
           FROM upload_tickets
           WHERE upload_id = $1`,
          [uploadId]
        )
      );

      if (ticketRes.rowCount === 0 || !ticketRes.rows[0].is_uploaded) {
        throw new NotFoundError('Uploaded file not found.');
      }

      const ticket = ticketRes.rows[0];
      if (ticket.visibility === 'CLUB_PRIVATE' && ticket.club_id) {
        const allowed = await isActiveClubMemberOrAdmin(
          ticket.club_id,
          req.user!.userId,
          req.user!.role
        );
        if (!allowed) {
          throw new ForbiddenError(
            'Only active club members and administrators can download private club chat files.',
            'CLUB_FILE_FORBIDDEN'
          );
        }
      }

      const download =
        String(req.query.download || '').toLowerCase() === '1' ||
        String(req.query.download || '').toLowerCase() === 'true';

      await serveStoredFile(res, {
        fileName: ticket.file_name,
        mimeType: ticket.file_type,
        storagePath: ticket.storage_path,
        storedName: ticket.stored_name,
        category: ticket.category,
        clubId: ticket.club_id,
        visibility: ticket.visibility,
        fileUrl: ticket.public_url,
        download,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
