import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import { UserRole } from '../../../../shared/types/index.js';

export const isAllowedUniversityEmail = (email: string): boolean => {
  const parts = email.toLowerCase().trim().split('@');
  if (parts.length !== 2) return false;
  const domain = parts[1];
  return env.allowedEmailDomains.includes(domain);
};

export const registerSchema = z.object({
  universityEmail: z
    .string({ required_error: 'University email is required' })
    .trim()
    .email('Invalid email format')
    .refine(isAllowedUniversityEmail, () => ({
      message: `Email must belong to ${env.allowedEmailDomains.map((d) => `@${d}`).join(', ')} domain`,
    })),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters long')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  fullName: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(150, 'Full name cannot exceed 150 characters'),
  studentId: z
    .string({ required_error: 'Student ID is required' })
    .trim()
    .min(1, 'Student ID is required')
    .regex(/^\d{4}20\d{3}$/, 'Invalid Student ID.'),
  departmentId: z
    .string()
    .uuid('Department ID must be a valid UUID')
    .optional()
    .nullable(),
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
  academicYear: z.number().int().min(1).max(7).optional(),
});

export const loginSchema = z
  .object({
    universityEmail: z.string().trim().email('Invalid email format').optional(),
    email: z.string().trim().email('Invalid email format').optional(),
    password: z
      .string({ required_error: 'Password is required' })
      .min(1, 'Password is required'),
  })
  .refine((data) => Boolean(data.universityEmail || data.email), {
    message: 'University email is required',
    path: ['universityEmail'],
  });

export const refreshTokenSchema = z.object({
  refreshToken: z
    .string({ required_error: 'Refresh token is required' })
    .min(1, 'Refresh token is required'),
});

export const logoutSchema = z
  .object({
    refreshToken: z.string().trim().min(1).optional(),
  })
  .optional()
  .default({});

export const verifyOtpSchema = z.object({
  universityEmail: z
    .string({ required_error: 'University email is required' })
    .trim()
    .email('Invalid email format')
    .refine(isAllowedUniversityEmail, () => ({
      message: `Email must belong to ${env.allowedEmailDomains.map((d) => `@${d}`).join(', ')} domain`,
    })),
  token: z
    .string({ required_error: 'Verification code is required' })
    .trim()
    .min(4, 'Verification code must be at least 4 characters')
    .max(12, 'Verification code is too long'),
  type: z.enum(['signup', 'email']).optional(),
});

export const resendOtpSchema = z.object({
  universityEmail: z
    .string({ required_error: 'University email is required' })
    .trim()
    .email('Invalid email format')
    .refine(isAllowedUniversityEmail, () => ({
      message: `Email must belong to ${env.allowedEmailDomains.map((d) => `@${d}`).join(', ')} domain`,
    })),
});

export const forgotPasswordSchema = z.object({
  universityEmail: z
    .string({ required_error: 'University email is required' })
    .trim()
    .email('Invalid email format')
    .refine(isAllowedUniversityEmail, () => ({
      message: `Email must belong to ${env.allowedEmailDomains.map((d) => `@${d}`).join(', ')} domain`,
    })),
});

export const resetPasswordSchema = z
  .object({
    newPassword: z
      .string({ required_error: 'New password is required' })
      .min(8, 'Password must be at least 8 characters long')
      .regex(/[A-Za-z]/, 'Password must contain at least one letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
    accessToken: z.string().trim().min(1).optional(),
    refreshToken: z.string().trim().min(1).optional(),
    tokenHash: z.string().trim().min(1).optional(),
    token: z.string().trim().min(1).optional(),
  })
  .refine((d) => Boolean(d.accessToken || d.tokenHash || d.token), {
    message: 'Password reset token or recovery session is required',
    path: ['token'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Current password is required' })
      .min(1, 'Current password is required'),
    newPassword: z
      .string({ required_error: 'New password is required' })
      .min(8, 'Password must be at least 8 characters long')
      .regex(/[A-Za-z]/, 'Password must contain at least one letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'New password must be different from your current password.',
    path: ['newPassword'],
  });

export const deactivateAccountSchema = z.object({
  password: z
    .string({ required_error: 'Current password is required' })
    .min(1, 'Current password is required'),
});

export const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');

export const generateNumericOtp = (): string =>
  String(crypto.randomInt(100000, 1000000));

export async function fetchFormattedAuthUser(userId: string) {
  const userQuery = await db.query<{
    user_id: string;
    university_email: string;
    role: UserRole;
    email_verified: boolean;
    is_verified: boolean;
    is_active: boolean;
    muted_until: Date | string | null;
    mute_reason: string | null;
    is_posting_restricted: boolean;
    restriction_reason: string | null;
    warnings_count: number;
    full_name: string;
    username: string;
    student_id: string | null;
    avatar_url: string | null;
    bio: string | null;
    department_id: string | null;
    department_name: string | null;
    department_code: string | null;
  }>(
    `SELECT u.user_id, u.university_email, u.role,
            u.email_verified, u.is_verified, u.is_active,
            u.muted_until, u.mute_reason, u.is_posting_restricted,
            u.restriction_reason, u.warnings_count,
            p.full_name, p.username, p.student_id, p.avatar_url, p.bio, p.department_id,
            d.name AS department_name, d.code AS department_code
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.user_id
     LEFT JOIN departments d ON d.department_id = p.department_id
     WHERE u.user_id = $1`,
    [userId]
  );

  if (userQuery.rowCount === 0) return null;
  const user = userQuery.rows[0];
  return {
    row: user,
    payload: {
      userId: user.user_id,
      email: user.university_email,
      universityEmail: user.university_email,
      role: user.role,
      emailVerified: user.email_verified,
      isVerified: user.is_verified,
      isActive: user.is_active,
      mutedUntil: user.muted_until
        ? new Date(user.muted_until).toISOString()
        : null,
      muteReason: user.mute_reason ?? null,
      isPostingRestricted: Boolean(user.is_posting_restricted),
      restrictionReason: user.restriction_reason ?? null,
      warningsCount: Number(user.warnings_count ?? 0),
      profile: {
        fullName: user.full_name,
        username: user.username,
        studentId: user.student_id,
        avatarUrl: user.avatar_url,
        bio: user.bio,
        departmentId: user.department_id,
        departmentName: user.department_name,
        departmentCode: user.department_code,
      },
    },
  };
}

export const signAccessToken = (user: {
  userId: string;
  universityEmail: string;
  role: UserRole;
}): string => {
  return jwt.sign(
    {
      sub: user.userId,
      email: user.universityEmail,
      role: user.role,
      type: 'access',
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
};

export const signRefreshToken = (user: {
  userId: string;
  universityEmail: string;
  role: UserRole;
}): string => {
  return jwt.sign(
    {
      sub: user.userId,
      email: user.universityEmail,
      role: user.role,
      jti: crypto.randomUUID(),
      type: 'refresh',
    },
    env.jwtRefreshSecret,
    { expiresIn: `${env.jwtRefreshExpiresInDays}d` }
  );
};
