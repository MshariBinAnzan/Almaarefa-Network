import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import {
  createSupabaseAuthClient,
  createSupabaseUserClient,
  getSupabaseAdminClient,
  isSupabaseAuthEnabled,
} from '../../config/supabase.js';
import { authenticate } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { UserRole } from '../../../../shared/types/index.js';
import { recordSystemEvent } from '../moderation/system-logger.service.js';
import { disconnectUserFromChats } from '../chat/chat.routes.js';
import {
  changePasswordSchema,
  deactivateAccountSchema,
  hashToken,
  signAccessToken,
  signRefreshToken,
} from './auth.shared.js';

export const authAccountRouter = Router();

// POST /api/v1/auth/change-password
authAccountRouter.post(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const universityEmail = req.user!.universityEmail;
      const { currentPassword, newPassword } = req.body;

      return await db.runAsSystem(async () => {
        if (isSupabaseAuthEnabled()) {
          const supabase = createSupabaseAuthClient();
          const { data: verifyData, error: verifyErr } =
            await supabase.auth.signInWithPassword({
              email: universityEmail,
              password: currentPassword,
            });

          if (verifyErr || !verifyData.user || !verifyData.session) {
            throw new BadRequestError(
              'Current password is incorrect.',
              [
                {
                  field: 'currentPassword',
                  issue: 'Current password is incorrect',
                },
              ],
              'INVALID_CURRENT_PASSWORD'
            );
          }

          const admin = getSupabaseAdminClient();
          if (admin) {
            const { error: updErr } = await admin.auth.admin.updateUserById(
              userId,
              { password: newPassword }
            );
            if (updErr) {
              throw new BadRequestError(
                updErr.message || 'Failed to update password.'
              );
            }
          } else {
            const userClient = createSupabaseUserClient(
              verifyData.session.access_token
            );
            const { error: updErr } = await userClient.auth.updateUser({
              password: newPassword,
            });
            if (updErr) {
              throw new BadRequestError(
                updErr.message || 'Failed to update password.'
              );
            }
          }

          const freshSignIn = await supabase.auth.signInWithPassword({
            email: universityEmail,
            password: newPassword,
          });
          if (freshSignIn.error || !freshSignIn.data.session) {
            throw new BadRequestError(
              freshSignIn.error?.message ||
                'Password updated, but failed to refresh session.'
            );
          }

          if (admin) {
            try {
              await admin.auth.admin.signOut(
                freshSignIn.data.session.access_token,
                'others'
              );
            } catch {
              // Non-fatal if scope signOut is unavailable
            }
          }

          void recordSystemEvent({
            level: 'INFO',
            category: 'AUTH',
            eventType: 'PASSWORD_CHANGED',
            statusCode: 200,
            method: req.method,
            path: req.originalUrl,
            userId,
            rawIp: req.ip,
            message: 'User changed account password',
          });

          return sendSuccess(
            res,
            {
              passwordUpdated: true,
              accessToken: freshSignIn.data.session.access_token,
              refreshToken: freshSignIn.data.session.refresh_token,
              expiresIn:
                freshSignIn.data.session.expires_in ?? env.jwtAccessExpiresIn,
            },
            200,
            'Password updated successfully.'
          );
        }

        const userQuery = await db.query<{
          user_id: string;
          university_email: string;
          password_hash: string | null;
          role: UserRole;
          is_active: boolean;
        }>(
          `SELECT user_id, university_email, password_hash, role, is_active
           FROM users
           WHERE user_id = $1`,
          [userId]
        );

        if (userQuery.rowCount === 0 || !userQuery.rows[0].password_hash) {
          throw new UnauthorizedError(
            'User account not found.',
            'UNAUTHORIZED'
          );
        }

        const user = userQuery.rows[0];
        const passwordValid = await bcrypt.compare(
          currentPassword,
          user.password_hash!
        );
        if (!passwordValid) {
          throw new BadRequestError(
            'Current password is incorrect.',
            [
              {
                field: 'currentPassword',
                issue: 'Current password is incorrect',
              },
            ],
            'INVALID_CURRENT_PASSWORD'
          );
        }

        const newPasswordHash = await bcrypt.hash(newPassword, 12);
        const accessToken = signAccessToken({
          userId: user.user_id,
          universityEmail: user.university_email,
          role: user.role,
        });
        const refreshToken = signRefreshToken({
          userId: user.user_id,
          universityEmail: user.university_email,
          role: user.role,
        });
        const expiresAt = new Date(
          Date.now() + env.jwtRefreshExpiresInDays * 24 * 60 * 60 * 1000
        );

        await db.withTransaction(async (tx) => {
          await tx.query(
            `UPDATE users
             SET password_hash = $2, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [userId, newPasswordHash]
          );
          await tx.query(
            `UPDATE refresh_tokens
             SET revoked_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [userId]
          );
          await tx.query(
            `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
             VALUES ($1, $2, $3)`,
            [userId, hashToken(refreshToken), expiresAt.toISOString()]
          );
        });

        void recordSystemEvent({
          level: 'INFO',
          category: 'AUTH',
          eventType: 'PASSWORD_CHANGED',
          statusCode: 200,
          method: req.method,
          path: req.originalUrl,
          userId,
          rawIp: req.ip,
          message: 'User changed account password',
        });

        return sendSuccess(
          res,
          {
            passwordUpdated: true,
            accessToken,
            refreshToken,
            expiresIn: env.jwtAccessExpiresIn,
          },
          200,
          'Password updated successfully.'
        );
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/auth/deactivate-account
authAccountRouter.post(
  '/deactivate-account',
  authenticate,
  validate({ body: deactivateAccountSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const universityEmail = req.user!.universityEmail;
      const { password } = req.body;

      if (req.user!.role === 'ADMIN') {
        throw new ForbiddenError(
          'Administrator accounts cannot be self-deactivated.',
          'ADMIN_SELF_DEACTIVATE_FORBIDDEN'
        );
      }

      await db.runAsSystem(async () => {
        if (isSupabaseAuthEnabled()) {
          const supabase = createSupabaseAuthClient();
          const { data: verifyData, error: verifyErr } =
            await supabase.auth.signInWithPassword({
              email: universityEmail,
              password,
            });
          if (verifyErr || !verifyData.user) {
            throw new BadRequestError(
              'Current password is incorrect.',
              [
                {
                  field: 'password',
                  issue: 'Current password is incorrect',
                },
              ],
              'INVALID_CURRENT_PASSWORD'
            );
          }
        } else {
          const userQuery = await db.query<{
            password_hash: string | null;
          }>(
            `SELECT password_hash
             FROM users
             WHERE user_id = $1`,
            [userId]
          );

          if (userQuery.rowCount === 0 || !userQuery.rows[0].password_hash) {
            throw new UnauthorizedError(
              'User account not found.',
              'UNAUTHORIZED'
            );
          }

          const passwordValid = await bcrypt.compare(
            password,
            userQuery.rows[0].password_hash!
          );
          if (!passwordValid) {
            throw new BadRequestError(
              'Current password is incorrect.',
              [
                {
                  field: 'password',
                  issue: 'Current password is incorrect',
                },
              ],
              'INVALID_CURRENT_PASSWORD'
            );
          }
        }

        await db.withTransaction(async (tx) => {
          await tx.query(
            `UPDATE users
             SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1`,
            [userId]
          );
          await tx.query(
            `UPDATE refresh_tokens
             SET revoked_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [userId]
          );
        });

        if (isSupabaseAuthEnabled()) {
          const rawToken = req.headers.authorization?.slice(7).trim();
          const admin = getSupabaseAdminClient();
          if (admin && rawToken) {
            try {
              await admin.auth.admin.signOut(rawToken, 'global');
            } catch {
              // Ignore if session sign-out fails
            }
          }
        }
      });

      disconnectUserFromChats(userId);

      void recordSystemEvent({
        level: 'WARN',
        category: 'AUTH',
        eventType: 'ACCOUNT_DEACTIVATED',
        statusCode: 200,
        method: req.method,
        path: req.originalUrl,
        userId,
        rawIp: req.ip,
        message: 'User deactivated their own account',
      });

      return sendSuccess(
        res,
        { deactivated: true },
        200,
        'Your account has been deactivated.'
      );
    } catch (err) {
      next(err);
    }
  }
);
