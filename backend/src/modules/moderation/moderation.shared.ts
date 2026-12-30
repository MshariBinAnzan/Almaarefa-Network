import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { db, DbClient } from '../../config/db.js';
import { env } from '../../config/env.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { PostAttachment } from '../../../../shared/types/index.js';
import { disconnectUserFromChats } from '../chat/chat.routes.js';
import { notificationsService } from '../notifications/notifications.service.js';

export const HIGH_PRIORITY_THRESHOLD = 3;

export function parseAttachments(raw: unknown): PostAttachment[] {
  if (Array.isArray(raw)) return raw as PostAttachment[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PostAttachment[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function cleanupUnreferencedLocalUpload(urlStr: string): void {
  if (!urlStr || typeof urlStr !== 'string') return;
  try {
    const u = new URL(urlStr, 'http://localhost');
    if (!u.pathname.startsWith('/uploads/')) return;
    const relPath = u.pathname.replace(/^\/uploads\//, '');
    if (!relPath || relPath.includes('..')) return;
    const baseDir = path.resolve(env.uploadStorageDir);
    const fullPath = path.resolve(baseDir, relPath);
    if (
      fullPath.startsWith(baseDir + path.sep) &&
      fs.existsSync(fullPath) &&
      fs.statSync(fullPath).isFile()
    ) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Non-fatal cleanup
  }
}

export async function applyUserSanction(
  tx: DbClient,
  opts: {
    targetUserId: string;
    adminId: string;
    sanctionType: 'WARNING' | 'MUTE' | 'RESTRICT_POSTING';
    reason: string;
    durationMinutes?: number;
    sourceReportType?: 'POST_REPORT' | 'COMMENT_REPORT' | 'CHAT_REPORT' | 'ADMIN';
    sourceReportId?: string | null;
  }
) {
  const {
    targetUserId,
    adminId,
    sanctionType,
    reason,
    durationMinutes,
    sourceReportType = 'ADMIN',
    sourceReportId = null,
  } = opts;

  if (targetUserId === adminId) {
    throw new ConflictError(
      'Administrators cannot issue warnings, mutes, or restrictions against their own account.'
    );
  }

  const userCheck = await tx.query<{ user_id: string }>(
    'SELECT user_id FROM users WHERE user_id = $1',
    [targetUserId]
  );
  if (userCheck.rowCount === 0) {
    throw new NotFoundError('Target user not found.');
  }

  let expiresAt: string | null = null;

  if (sanctionType === 'WARNING') {
    await tx.query(
      `UPDATE users
       SET warnings_count = warnings_count + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $1`,
      [targetUserId]
    );
    await notificationsService.createNotification(
      {
        userId: targetUserId,
        type: 'MODERATION_NOTICE',
        title: 'Community Guidelines Warning',
        message: `You have received an official warning from campus moderation: ${reason}`,
        referenceType: sourceReportType,
        referenceId: sourceReportId ?? targetUserId,
      },
      tx
    );
  } else if (sanctionType === 'MUTE') {
    const mins = Math.max(5, Math.min(durationMinutes ?? 60, 60 * 24 * 30));
    expiresAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
    await tx.query(
      `UPDATE users
       SET muted_until = $2::timestamptz,
           mute_reason = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $1`,
      [targetUserId, expiresAt, reason]
    );
    const label =
      mins >= 1440
        ? `${Math.round(mins / 1440)} day(s)`
        : mins >= 60
          ? `${Math.round(mins / 60)} hour(s)`
          : `${mins} minute(s)`;
    await notificationsService.createNotification(
      {
        userId: targetUserId,
        type: 'MODERATION_NOTICE',
        title: `Posting & Chat Timeout (${label})`,
        message: `Your posting and messaging privileges are temporarily paused for ${label}. Reason: ${reason}`,
        referenceType: sourceReportType,
        referenceId: sourceReportId ?? targetUserId,
      },
      tx
    );
  } else if (sanctionType === 'RESTRICT_POSTING') {
    await tx.query(
      `UPDATE users
       SET is_posting_restricted = TRUE,
           restriction_reason = $2,
           restricted_at = CURRENT_TIMESTAMP,
           restricted_by = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $1`,
      [targetUserId, reason, adminId]
    );
    await notificationsService.createNotification(
      {
        userId: targetUserId,
        type: 'MODERATION_NOTICE',
        title: 'Posting & Messaging Privileges Restricted',
        message: `Your posting and messaging privileges have been restricted (${reason}). You can still view your courses, clubs, and campus updates. To regain posting privileges, please contact support.`,
        referenceType: sourceReportType,
        referenceId: sourceReportId ?? targetUserId,
      },
      tx
    );
  }

  await tx.query(
    `INSERT INTO user_sanctions (
       user_id, issued_by, sanction_type, scope, reason,
       duration_minutes, expires_at, source_report_type, source_report_id, is_active
     ) VALUES ($1, $2, $3, 'GLOBAL', $4, $5, $6::timestamptz, $7, $8, TRUE)`,
    [
      targetUserId,
      adminId,
      sanctionType,
      reason,
      sanctionType === 'MUTE' ? (durationMinutes ?? 60) : null,
      expiresAt,
      sourceReportType,
      sourceReportId,
    ]
  );

  await tx.query(
    `INSERT INTO admin_audit_logs (admin_id, action_type, target_type, target_id, action_details)
     VALUES ($1, $2, 'USER', $3, $4)`,
    [
      adminId,
      `SANCTION_${sanctionType}`,
      targetUserId,
      JSON.stringify({
        reason,
        durationMinutes: sanctionType === 'MUTE' ? (durationMinutes ?? 60) : null,
        expiresAt,
        sourceReportType,
        sourceReportId,
      }),
    ]
  );

  return { expiresAt };
}

export const createReportSchema = z.object({
  postId: z.string().uuid('postId must be a valid UUID'),
  commentId: z.string().uuid('commentId must be a valid UUID').optional().nullable(),
  reason: z.string().trim().min(2, 'Reason is required').max(150),
  description: z.string().trim().max(2000).optional().nullable(),
});

export const supportAppealSchema = z.object({
  message: z
    .string({ required_error: 'Appeal message is required' })
    .trim()
    .min(10, 'Please explain your request in at least 10 characters.')
    .max(2000, 'Appeal message cannot exceed 2000 characters.'),
});

export const reviewAppealSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(1000).optional().nullable(),
});

export const moderationActionSchema = z.object({
  reportId: z.string().uuid('reportId must be a valid UUID').optional().nullable(),
  postId: z.string().uuid('postId must be a valid UUID'),
  commentId: z.string().uuid('commentId must be a valid UUID').optional().nullable(),
  actionType: z.enum([
    'DELETE_POST',
    'DELETE_COMMENT',
    'APPROVE_POST',
    'APPROVE_COMMENT',
    'DISMISS_REPORT',
    'KEEP_POST',
  ]),
  reason: z.string().trim().min(2, 'Moderation reason is required').max(1000),
  suspendUser: z.boolean().default(false),
  dismissAllForTarget: z.boolean().default(true),
  sanction: z
    .object({
      type: z.enum(['WARNING', 'MUTE', 'RESTRICT_POSTING']),
      durationMinutes: z.number().int().min(5).max(43200).optional(),
      reason: z.string().trim().max(500).optional(),
    })
    .optional()
    .nullable(),
});

export const chatReportActionSchema = z.object({
  actionType: z.enum(['DISMISS', 'WARN', 'MUTE', 'RESTRICT_POSTING']),
  reason: z.string().trim().min(2, 'Moderation reason is required').max(1000),
  durationMinutes: z.number().int().min(5).max(43200).optional(),
  deleteMessage: z.boolean().default(false),
  unhideMessage: z.boolean().default(false),
});

export const reviewClubCreationSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(1000).optional().nullable(),
});

export const reviewCourseGroupRequestSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(1000).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  semester: z.string().trim().min(2).max(50).optional().nullable(),
  academicYear: z.number().int().min(2020).max(2100).optional().nullable(),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(['STUDENT', 'CLUB_LEADER', 'FACULTY', 'ADMIN']),
});

export const escalateReportSchema = z.object({
  isEscalated: z.boolean(),
  internalNotes: z.string().trim().max(2000).optional().nullable(),
});
