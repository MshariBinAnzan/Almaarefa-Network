import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import {
  createSupabaseAuthClient,
  createSupabaseUserClient,
  isSupabaseAuthEnabled,
} from '../../config/supabase.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { UserRole } from '../../../../shared/types/index.js';
import { recordSystemEvent } from '../moderation/system-logger.service.js';
import {
  verifyOtpSchema,
  resendOtpSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  hashToken,
  generateNumericOtp,
  fetchFormattedAuthUser,
  signAccessToken,
  signRefreshToken,
} from './auth.shared.js';

export const authRecoveryRouter = Router();

// POST /api/v1/auth/verify-otp
authRecoveryRouter.post(
  '/verify-otp',
  validate({ body: verifyOtpSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      return await db.runAsSystem(async () => {
        const normalizedEmail = req.body.universityEmail.toLowerCase().trim();
        const token = req.body.token.trim();
        const requestedType = req.body.type;

        if (isSupabaseAuthEnabled()) {
          const supabase = createSupabaseAuthClient();
          let verifyRes = await supabase.auth.verifyOtp({
            email: normalizedEmail,
            token,
            type: requestedType || 'signup',
          });

          if ((verifyRes.error || !verifyRes.data.user) && !requestedType) {
            verifyRes = await supabase.auth.verifyOtp({
              email: normalizedEmail,
              token,
              type: 'email',
            });
          }

          if (verifyRes.error || !verifyRes.data.user || !verifyRes.data.session) {
            throw new BadRequestError(
              verifyRes.error?.message || 'Invalid or expired verification code.',
              undefined,
              'INVALID_OTP'
            );
          }

          const authUser = verifyRes.data.user;
          await db.query(
            `UPDATE users
             SET email_verified = TRUE, is_verified = TRUE, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 OR LOWER(university_email) = $2`,
            [authUser.id, normalizedEmail]
          );

          const formatted = await fetchFormattedAuthUser(authUser.id);
          if (!formatted) {
            throw new UnauthorizedError('User profile not initialized.', 'UNAUTHORIZED');
          }
          if (!formatted.row.is_active) {
            throw new ForbiddenError(
              'Your account has been suspended by an administrator.',
              'ACCOUNT_SUSPENDED'
            );
          }

          return sendSuccess(
            res,
            {
              accessToken: verifyRes.data.session.access_token,
              refreshToken: verifyRes.data.session.refresh_token,
              expiresIn:
                verifyRes.data.session.expires_in ?? env.jwtAccessExpiresIn,
              user: formatted.payload,
            },
            200,
            'Email verified successfully.'
          );
        }

        const userLookup = await db.query<{
          user_id: string;
          university_email: string;
          role: UserRole;
          is_active: boolean;
        }>(
          `SELECT user_id, university_email, role, is_active
           FROM users
           WHERE LOWER(university_email) = $1`,
          [normalizedEmail]
        );

        if (userLookup.rowCount === 0) {
          throw new BadRequestError(
            'Invalid or expired verification code.',
            undefined,
            'INVALID_OTP'
          );
        }

        const userRow = userLookup.rows[0];
        if (!userRow.is_active) {
          throw new ForbiddenError(
            'Your account has been suspended by an administrator.',
            'ACCOUNT_SUSPENDED'
          );
        }

        const otpRes = await db.query<{
          otp_id: string;
          expires_at: Date | string;
        }>(
          `SELECT otp_id, expires_at
           FROM auth_otps
           WHERE LOWER(email) = $1
             AND purpose = 'EMAIL_VERIFY'
             AND code_hash = $2
             AND consumed_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1`,
          [normalizedEmail, hashToken(token)]
        );

        if (
          otpRes.rowCount === 0 ||
          new Date(otpRes.rows[0].expires_at).getTime() < Date.now()
        ) {
          throw new BadRequestError(
            'Invalid or expired verification code.',
            undefined,
            'INVALID_OTP'
          );
        }

        await db.withTransaction(async (tx) => {
          await tx.query(
            `UPDATE auth_otps
             SET consumed_at = CURRENT_TIMESTAMP
             WHERE otp_id = $1`,
            [otpRes.rows[0].otp_id]
          );
          await tx.query(
            `UPDATE users
             SET email_verified = TRUE, is_verified = TRUE, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [userRow.user_id]
          );
        });

        const formatted = await fetchFormattedAuthUser(userRow.user_id);
        if (!formatted) {
          throw new UnauthorizedError('User profile not initialized.', 'UNAUTHORIZED');
        }

        const accessToken = signAccessToken({
          userId: userRow.user_id,
          universityEmail: userRow.university_email,
          role: userRow.role,
        });
        const refreshToken = signRefreshToken({
          userId: userRow.user_id,
          universityEmail: userRow.university_email,
          role: userRow.role,
        });
        const expiresAt = new Date(
          Date.now() + env.jwtRefreshExpiresInDays * 24 * 60 * 60 * 1000
        );
        await db.query(
          `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [userRow.user_id, hashToken(refreshToken), expiresAt.toISOString()]
        );

        return sendSuccess(
          res,
          {
            accessToken,
            refreshToken,
            expiresIn: env.jwtAccessExpiresIn,
            user: formatted.payload,
          },
          200,
          'Email verified successfully.'
        );
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/auth/resend-otp
authRecoveryRouter.post(
  '/resend-otp',
  validate({ body: resendOtpSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      return await db.runAsSystem(async () => {
        const normalizedEmail = req.body.universityEmail.toLowerCase().trim();

        if (isSupabaseAuthEnabled()) {
          const supabase = createSupabaseAuthClient();
          const { error } = await supabase.auth.resend({
            type: 'signup',
            email: normalizedEmail,
            options: {
              emailRedirectTo: `${env.publicBaseUrl}/login.html`,
            },
          });

          if (error) {
            throw new BadRequestError(
              error.message || 'Unable to resend verification code.'
            );
          }

          return sendSuccess(
            res,
            { sent: true },
            200,
            'Verification code resent to your university email.'
          );
        }

        const userRes = await db.query<{
          user_id: string;
          is_verified: boolean;
          is_active: boolean;
        }>(
          `SELECT user_id, is_verified, is_active
           FROM users
           WHERE LOWER(university_email) = $1`,
          [normalizedEmail]
        );

        let devOtpCode: string | undefined;
        if (
          userRes.rowCount > 0 &&
          userRes.rows[0].is_active &&
          !userRes.rows[0].is_verified
        ) {
          const otpCode = generateNumericOtp();
          const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
          await db.withTransaction(async (tx) => {
            await tx.query(
              `UPDATE auth_otps
               SET consumed_at = CURRENT_TIMESTAMP
               WHERE LOWER(email) = $1 AND purpose = 'EMAIL_VERIFY' AND consumed_at IS NULL`,
              [normalizedEmail]
            );
            await tx.query(
              `INSERT INTO auth_otps (user_id, email, purpose, code_hash, expires_at)
               VALUES ($1, $2, 'EMAIL_VERIFY', $3, $4)`,
              [
                userRes.rows[0].user_id,
                normalizedEmail,
                hashToken(otpCode),
                expiresAt.toISOString(),
              ]
            );
          });
          if (env.nodeEnv !== 'production') {
            devOtpCode = otpCode;
          }
          if (env.nodeEnv === 'development') {
            console.log(
              `[Almaarefa Auth] Resent Email OTP for ${normalizedEmail}: ${otpCode}`
            );
          }
        }

        return sendSuccess(
          res,
          {
            sent: true,
            ...(devOtpCode ? { devOtpCode } : {}),
          },
          200,
          'If an unverified account exists for this email, a new verification code has been sent.'
        );
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/auth/forgot-password
authRecoveryRouter.post(
  '/forgot-password',
  validate({ body: forgotPasswordSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      return await db.runAsSystem(async () => {
        const normalizedEmail = req.body.universityEmail.toLowerCase().trim();
        const redirectTo = `${env.publicBaseUrl}/reset-password.html`;

        void recordSystemEvent({
          level: 'INFO',
          category: 'AUTH',
          eventType: 'PASSWORD_RESET_REQUESTED',
          statusCode: 200,
          method: req.method,
          path: req.originalUrl,
          rawIp: req.ip,
          message: 'Password reset requested',
          metadata: {
            emailDomain: normalizedEmail.split('@')[1] || null,
          },
        });

        if (isSupabaseAuthEnabled()) {
          const supabase = createSupabaseAuthClient();
          const { error } = await supabase.auth.resetPasswordForEmail(
            normalizedEmail,
            { redirectTo }
          );

          if (error) {
            throw new BadRequestError(
              error.message || 'Unable to send password reset email.'
            );
          }

          return sendSuccess(
            res,
            { sent: true },
            200,
            'If an account exists for that email, a password reset link has been sent.'
          );
        }

        const userRes = await db.query<{
          user_id: string;
          is_active: boolean;
        }>(
          `SELECT user_id, is_active
           FROM users
           WHERE LOWER(university_email) = $1`,
          [normalizedEmail]
        );

        let devResetToken: string | undefined;
        let devResetUrl: string | undefined;

        if (userRes.rowCount > 0 && userRes.rows[0].is_active) {
          const resetToken = crypto.randomBytes(24).toString('hex');
          const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
          await db.withTransaction(async (tx) => {
            await tx.query(
              `UPDATE auth_otps
               SET consumed_at = CURRENT_TIMESTAMP
               WHERE LOWER(email) = $1 AND purpose = 'PASSWORD_RESET' AND consumed_at IS NULL`,
              [normalizedEmail]
            );
            await tx.query(
              `INSERT INTO auth_otps (user_id, email, purpose, code_hash, expires_at)
               VALUES ($1, $2, 'PASSWORD_RESET', $3, $4)`,
              [
                userRes.rows[0].user_id,
                normalizedEmail,
                hashToken(resetToken),
                expiresAt.toISOString(),
              ]
            );
          });

          if (env.nodeEnv !== 'production') {
            devResetToken = resetToken;
            devResetUrl = `${redirectTo}?token=${encodeURIComponent(resetToken)}`;
          }
          if (env.nodeEnv === 'development') {
            console.log(
              `[Almaarefa Auth] Password reset link for ${normalizedEmail}: ${redirectTo}?token=${resetToken}`
            );
          }
        }

        return sendSuccess(
          res,
          {
            sent: true,
            ...(devResetToken ? { devResetToken, devResetUrl } : {}),
          },
          200,
          'If an account exists for that university email, a password reset link has been sent.'
        );
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/auth/reset-password
authRecoveryRouter.post(
  '/reset-password',
  validate({ body: resetPasswordSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      return await db.runAsSystem(async () => {
        const { newPassword, accessToken, refreshToken, tokenHash, token } =
          req.body;

        if (isSupabaseAuthEnabled()) {
          if (tokenHash) {
            const supabase = createSupabaseAuthClient();
            const verifyRes = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: 'recovery',
            });
            if (verifyRes.error || !verifyRes.data.session) {
              throw new BadRequestError(
                verifyRes.error?.message ||
                  'Reset link is invalid or has expired.',
                undefined,
                'INVALID_RESET_TOKEN'
              );
            }
            const userClient = createSupabaseUserClient(
              verifyRes.data.session.access_token
            );
            await userClient.auth.setSession({
              access_token: verifyRes.data.session.access_token,
              refresh_token: verifyRes.data.session.refresh_token,
            });
            const updRes = await userClient.auth.updateUser({
              password: newPassword,
            });
            if (updRes.error) {
              throw new BadRequestError(
                updRes.error.message || 'Failed to update password.'
              );
            }
            return sendSuccess(
              res,
              { passwordUpdated: true },
              200,
              'Password updated successfully. You can now sign in.'
            );
          }

          if (accessToken && refreshToken) {
            const supabase = createSupabaseAuthClient();
            const sessionRes = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (sessionRes.error || !sessionRes.data.user) {
              throw new BadRequestError(
                sessionRes.error?.message ||
                  'Reset session is invalid or has expired.',
                undefined,
                'INVALID_RESET_TOKEN'
              );
            }
            const updRes = await supabase.auth.updateUser({
              password: newPassword,
            });
            if (updRes.error) {
              throw new BadRequestError(
                updRes.error.message || 'Failed to update password.'
              );
            }
            return sendSuccess(
              res,
              { passwordUpdated: true },
              200,
              'Password updated successfully. You can now sign in.'
            );
          }

          if (accessToken) {
            const supabase = createSupabaseAuthClient();
            const { data: userData, error: userErr } =
              await supabase.auth.getUser(accessToken);
            if (userErr || !userData.user) {
              throw new BadRequestError(
                'Reset link is invalid or has expired.',
                undefined,
                'INVALID_RESET_TOKEN'
              );
            }
            const userClient = createSupabaseUserClient(accessToken);
            const { error: updErr } = await userClient.auth.updateUser({
              password: newPassword,
            });
            if (updErr) {
              throw new BadRequestError(updErr.message);
            }
            return sendSuccess(
              res,
              { passwordUpdated: true },
              200,
              'Password updated successfully. You can now sign in.'
            );
          }

          throw new BadRequestError(
            'Missing password recovery token or session.',
            undefined,
            'INVALID_RESET_TOKEN'
          );
        }

        const rawToken = token || tokenHash;
        if (!rawToken) {
          throw new BadRequestError(
            'Password reset token is required.',
            undefined,
            'INVALID_RESET_TOKEN'
          );
        }

        const tokenRes = await db.query<{
          otp_id: string;
          user_id: string | null;
          expires_at: Date | string;
        }>(
          `SELECT otp_id, user_id, expires_at
           FROM auth_otps
           WHERE purpose = 'PASSWORD_RESET'
             AND code_hash = $1
             AND consumed_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1`,
          [hashToken(rawToken)]
        );

        if (
          tokenRes.rowCount === 0 ||
          !tokenRes.rows[0].user_id ||
          new Date(tokenRes.rows[0].expires_at).getTime() < Date.now()
        ) {
          throw new BadRequestError(
            'Password reset link is invalid or has expired.',
            undefined,
            'INVALID_RESET_TOKEN'
          );
        }

        const targetUserId = tokenRes.rows[0].user_id;
        const newPasswordHash = await bcrypt.hash(newPassword, 12);

        await db.withTransaction(async (tx) => {
          await tx.query(
            `UPDATE users
             SET password_hash = $2, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [targetUserId, newPasswordHash]
          );
          await tx.query(
            `UPDATE auth_otps
             SET consumed_at = CURRENT_TIMESTAMP
             WHERE otp_id = $1`,
            [tokenRes.rows[0].otp_id]
          );
          await tx.query(
            `UPDATE refresh_tokens
             SET revoked_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [targetUserId]
          );
        });

        return sendSuccess(
          res,
          { passwordUpdated: true },
          200,
          'Password updated successfully. You can now sign in.'
        );
      });
    } catch (err) {
      next(err);
    }
  }
);
