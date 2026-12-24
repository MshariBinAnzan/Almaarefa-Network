import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../config/db.js';
import {
  createSupabaseAuthClient,
  isSupabaseAuthEnabled,
} from '../config/supabase.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { UserRole } from '../../../shared/types/index.js';

export interface AuthenticatedUser {
  userId: string;
  universityEmail: string;
  role: UserRole;
  isVerified: boolean;
  isActive: boolean;
  mutedUntil: string | null;
  muteReason: string | null;
  isPostingRestricted: boolean;
  restrictionReason: string | null;
  warningsCount: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      accessToken?: string;
    }
  }
}

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: UserRole;
  type: 'access';
}

async function verifyAccessTokenSub(token: string): Promise<string> {
  if (isSupabaseAuthEnabled()) {
    try {
      const supabase = createSupabaseAuthClient();
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data.user) {
        return data.user.id;
      }
      const msg = (error?.message || '').toLowerCase();
      if (msg.includes('expired')) {
        throw new UnauthorizedError(
          'Access token has expired. Please refresh your token.',
          'TOKEN_EXPIRED'
        );
      }
      if (error) {
        throw new UnauthorizedError(
          'Invalid authentication token.',
          'INVALID_TOKEN'
        );
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        throw err;
      }
      if (env.supabaseJwtSecret) {
        try {
          const decoded = jwt.verify(token, env.supabaseJwtSecret) as {
            sub?: string;
          };
          if (decoded?.sub) {
            return decoded.sub;
          }
        } catch (jwtErr: any) {
          if (jwtErr?.name === 'TokenExpiredError') {
            throw new UnauthorizedError(
              'Access token has expired. Please refresh your token.',
              'TOKEN_EXPIRED'
            );
          }
          throw new UnauthorizedError(
            'Invalid authentication token.',
            'INVALID_TOKEN'
          );
        }
      }
      throw new UnauthorizedError(
        'Invalid authentication token.',
        'INVALID_TOKEN'
      );
    }

    throw new UnauthorizedError(
      'Invalid authentication token.',
      'INVALID_TOKEN'
    );
  }

  let decoded: JwtAccessPayload;
  try {
    decoded = jwt.verify(token, env.jwtAccessSecret) as JwtAccessPayload;
  } catch (jwtErr: any) {
    if (jwtErr?.name === 'TokenExpiredError') {
      throw new UnauthorizedError(
        'Access token has expired. Please refresh your token.',
        'TOKEN_EXPIRED'
      );
    }
    throw new UnauthorizedError(
      'Invalid authentication token.',
      'INVALID_TOKEN'
    );
  }

  if (decoded.type !== 'access' || !decoded.sub) {
    throw new UnauthorizedError(
      'Invalid access token payload.',
      'INVALID_TOKEN'
    );
  }

  return decoded.sub;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError(
        'Missing or invalid Authorization Bearer header.',
        'UNAUTHORIZED'
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Authentication token is missing.', 'UNAUTHORIZED');
    }

    const userId = await verifyAccessTokenSub(token);

    const userRes = await db.runAsSystem(() =>
      db.query<{
        user_id: string;
        university_email: string;
        role: UserRole;
        is_verified: boolean;
        is_active: boolean;
        muted_until: Date | string | null;
        mute_reason: string | null;
        is_posting_restricted: boolean;
        restriction_reason: string | null;
        warnings_count: number;
      }>(
        `SELECT user_id, university_email, role, is_verified, is_active,
                muted_until, mute_reason, is_posting_restricted, restriction_reason, warnings_count
         FROM users
         WHERE user_id = $1`,
        [userId]
      )
    );

    if (userRes.rowCount === 0) {
      throw new UnauthorizedError('User account no longer exists.', 'UNAUTHORIZED');
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      throw new ForbiddenError(
        'Your account has been suspended by an administrator.',
        'ACCOUNT_SUSPENDED'
      );
    }

    req.user = {
      userId: user.user_id,
      universityEmail: user.university_email,
      role: user.role,
      isVerified: user.is_verified,
      isActive: user.is_active,
      mutedUntil: user.muted_until ? new Date(user.muted_until).toISOString() : null,
      muteReason: user.mute_reason ?? null,
      isPostingRestricted: Boolean(user.is_posting_restricted),
      restrictionReason: user.restriction_reason ?? null,
      warningsCount: Number(user.warnings_count ?? 0),
    };
    req.accessToken = token;

    db.runWithUserContext(
      {
        userId: req.user.userId,
        role: req.user.role,
        email: req.user.universityEmail,
      },
      () => next()
    );
  } catch (err) {
    next(err);
  }
}

export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next();
    }

    const userId = await verifyAccessTokenSub(token);
    if (userId) {
      const userRes = await db.runAsSystem(() =>
        db.query<{
          user_id: string;
          university_email: string;
          role: UserRole;
          is_verified: boolean;
          is_active: boolean;
          muted_until: Date | string | null;
          mute_reason: string | null;
          is_posting_restricted: boolean;
          restriction_reason: string | null;
          warnings_count: number;
        }>(
          `SELECT user_id, university_email, role, is_verified, is_active,
                  muted_until, mute_reason, is_posting_restricted, restriction_reason, warnings_count
           FROM users
           WHERE user_id = $1 AND is_active = TRUE`,
          [userId]
        )
      );
      if (userRes.rowCount > 0) {
        const user = userRes.rows[0];
        req.user = {
          userId: user.user_id,
          universityEmail: user.university_email,
          role: user.role,
          isVerified: user.is_verified,
          isActive: user.is_active,
          mutedUntil: user.muted_until ? new Date(user.muted_until).toISOString() : null,
          muteReason: user.mute_reason ?? null,
          isPostingRestricted: Boolean(user.is_posting_restricted),
          restrictionReason: user.restriction_reason ?? null,
          warningsCount: Number(user.warnings_count ?? 0),
        };
        req.accessToken = token;
        return db.runWithUserContext(
          {
            userId: req.user.userId,
            role: req.user.role,
            email: req.user.universityEmail,
          },
          () => next()
        );
      }
    }
    next();
  } catch {
    // Ignore invalid optional tokens
    next();
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(
        new UnauthorizedError('Authentication required.', 'UNAUTHORIZED')
      );
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

export function requireCanWrite(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    return next(
      new UnauthorizedError('Authentication required.', 'UNAUTHORIZED')
    );
  }
  if (req.user.isPostingRestricted) {
    return next(
      new ForbiddenError(
        'Your posting and messaging privileges have been restricted. To regain posting privileges, please contact support.',
        'POSTING_RESTRICTED'
      )
    );
  }
  if (req.user.mutedUntil) {
    const expiryMs = new Date(req.user.mutedUntil).getTime();
    if (!Number.isNaN(expiryMs) && expiryMs > Date.now()) {
      const reasonSuffix = req.user.muteReason
        ? ` Reason: ${req.user.muteReason}`
        : '';
      return next(
        new ForbiddenError(
          `You are temporarily timed out from posting and messaging until ${req.user.mutedUntil}.${reasonSuffix}`,
          'USER_MUTED'
        )
      );
    }
  }
  next();
}
