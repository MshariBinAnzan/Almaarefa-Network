import express, { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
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

const normalizeMime = (mime: string): string =>
  mime === 'image/jpg' ? 'image/jpeg' : mime;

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
    .string({ required_error: 'fileType is required' })
    .trim()
    .toLowerCase(),
  category: z
    .enum([
      'verification',
      'avatar',
      'attachment',
      'proposal',
      'club_logo',
      'event_banner',
    ])
    .default('attachment'),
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
      const { fileName, fileType, category, sizeBytes } = req.body;

      const ext = path.extname(fileName).toLowerCase();
      if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
        throw new ValidationError(
          `Unsupported file extension "${ext || 'none'}". Allowed: JPG, PNG, WEBP, PDF, DOC, DOCX, PPT, PPTX, TXT, ZIP.`,
          [
            {
              field: 'fileName',
              issue: 'File extension is not permitted',
            },
          ]
        );
      }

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
      const storedName = `${uniquePrefix}-${safeBaseName}${ext}`;
      const publicUrl =
        category === 'verification'
          ? `${env.publicBaseUrl}${env.apiPrefix}/uploads/verification/${storedName}`
          : `${env.publicBaseUrl}/uploads/${category}/${storedName}`;
      const expiresAt = new Date(
        Date.now() + env.uploadPresignedExpiresSeconds * 1000
      );

      const inserted = await db.query<{
        upload_id: string;
        public_url: string;
        expires_at: Date | string;
      }>(
        `INSERT INTO upload_tickets (user_id, file_name, stored_name, file_type, category, size_bytes, public_url, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING upload_id, public_url, expires_at`,
        [
          userId,
          fileName,
          storedName,
          fileType,
          category,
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
        file_type: string;
        size_bytes: number | null;
        public_url: string;
        is_uploaded: boolean;
        expires_at: Date | string;
      }>(
        `SELECT upload_id, user_id, stored_name, category, file_type, size_bytes, public_url, is_uploaded, expires_at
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
        normalizeMime(rawContentType) !==
          normalizeMime(ticket.file_type.toLowerCase())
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

      const categoryDir = path.join(env.uploadStorageDir, ticket.category);
      fs.mkdirSync(categoryDir, { recursive: true });
      const targetPath = path.join(categoryDir, path.basename(ticket.stored_name));
      fs.writeFileSync(targetPath, bodyBuffer);

      await db.query(
        `UPDATE upload_tickets
         SET is_uploaded = TRUE, size_bytes = $2
         WHERE upload_id = $1`,
        [uploadId, bodyBuffer.length]
      );

      return sendSuccess(
        res,
        {
          uploadId: ticket.upload_id,
          publicUrl: ticket.public_url,
          fileUrl: ticket.public_url,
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

// GET /api/v1/uploads/verification/:storedName (Authenticated owner or ADMIN only)
router.get(
  '/verification/:storedName',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const safeName = path.basename(req.params.storedName);

      const ticketRes = await db.query<{
        user_id: string;
        file_type: string;
        stored_name: string;
      }>(
        `SELECT user_id, file_type, stored_name
         FROM upload_tickets
         WHERE stored_name = $1 AND category = 'verification' AND is_uploaded = TRUE`,
        [safeName]
      );

      if (ticketRes.rowCount === 0) {
        throw new NotFoundError('Verification document not found.');
      }

      const ticket = ticketRes.rows[0];
      if (
        req.user!.role !== 'ADMIN' &&
        ticket.user_id !== req.user!.userId
      ) {
        throw new ForbiddenError(
          'You do not have permission to access this verification document.'
        );
      }

      const targetPath = path.resolve(
        env.uploadStorageDir,
        'verification',
        safeName
      );
      if (!fs.existsSync(targetPath)) {
        throw new NotFoundError('Verification document file missing on disk.');
      }

      res.type(ticket.file_type);
      return res.sendFile(targetPath);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
