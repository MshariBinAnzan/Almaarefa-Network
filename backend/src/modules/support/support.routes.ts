import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../../config/db.js';
import {
  authenticate,
  authorize,
  optionalAuthenticate,
} from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { sendCreated, sendSuccess } from '../../utils/response.js';
import {
  LLMProviderError,
  RAGConfigurationError,
  ragEngine,
} from './rag-engine.service.js';
import {
  MAX_SUPPORT_MESSAGE_LENGTH,
  supportCoordinator,
} from './support-coordinator.service.js';
import { supportDb } from './support-db.service.js';
import type { SupportSessionState } from '../../../../shared/types/index.js';

export const supportRouter = Router();
export const adminSupportRouter = Router();

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_KB_UPLOAD_BYTES = 5 * 1024 * 1024;

function extractClientIp(req: Request): string {
  return req.ip || 'unknown';
}

function cleanSessionId(raw: string | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .slice(0, 120);
  if (!cleaned) {
    throw new ValidationError('Invalid support sessionId.', [
      { field: 'sessionId', issue: 'sessionId is required' },
    ]);
  }
  return cleaned;
}

async function resolveUserDisplayIdentity(
  userId?: string | null,
  fallbackEmail?: string | null
): Promise<{ fullName: string; email: string | null }> {
  if (!userId) {
    return { fullName: 'Visitor', email: fallbackEmail ?? null };
  }
  const res = await db.runAsSystem(() =>
    db.query<{ full_name: string | null; university_email: string | null }>(
      `SELECT p.full_name, u.university_email
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.user_id
       WHERE u.user_id = $1`,
      [userId]
    )
  );
  const row = res.rows[0];
  return {
    fullName: (row?.full_name || '').trim() || 'Almaarefa Student',
    email: row?.university_email || fallbackEmail || null,
  };
}

async function resolveAdminAgentName(userId: string): Promise<string> {
  const res = await db.runAsSystem(() =>
    db.query<{ full_name: string | null }>(
      `SELECT full_name FROM profiles WHERE user_id = $1`,
      [userId]
    )
  );
  return (res.rows[0]?.full_name || '').trim() || 'Campus Technical Support';
}

async function logAdminSupportAudit(
  adminId: string,
  actionType: string,
  targetType: 'SUPPORT_SESSION' | 'SUPPORT_KB',
  targetId: string | null,
  details: Record<string, unknown>
): Promise<void> {
  try {
    const uuidTarget = targetId && UUID_RE.test(targetId) ? targetId : null;
    await db.runAsSystem(() =>
      db.query(
        `INSERT INTO admin_audit_logs (
           admin_id, action_type, target_type, target_id, action_details
         ) VALUES ($1, $2, $3, $4, $5)`,
        [adminId, actionType, targetType, uuidTarget, JSON.stringify(details)]
      )
    );
  } catch {
    // Non-fatal audit logging
  }
}

// ============================================================================
// PUBLIC / STUDENT VISITOR ROUTES (/api/v1/support)
// Note: No `requireCanWrite` so restricted/muted students can reach Support!
// ============================================================================

const initSessionSchema = z.object({
  sessionId: z.string().trim().min(4).max(120).optional(),
  visitorToken: z.string().trim().min(8).max(128).optional(),
  visitorName: z.string().trim().min(1).max(120).optional(),
});

const visitorMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(
      MAX_SUPPORT_MESSAGE_LENGTH,
      `Message exceeds ${MAX_SUPPORT_MESSAGE_LENGTH} characters.`
    ),
  visitorToken: z.string().trim().max(128).optional(),
  visitorName: z.string().trim().max(120).optional(),
});

const visitorEscalateSchema = z.object({
  visitorToken: z.string().trim().max(128).optional(),
  reason: z.string().trim().max(300).optional(),
});

const visitorEmailSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(255),
  visitorToken: z.string().trim().max(128).optional(),
});

// GET /api/v1/support/health
supportRouter.get(
  '/health',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const kb = await supportDb.getKbStats();
      return sendSuccess(res, {
        status: 'ok',
        ai: ragEngine.healthInfo(),
        kb,
        activeVisitors: supportCoordinator.activeVisitorCount,
        activeAgents: supportCoordinator.activeAdminCount,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/support/sessions
supportRouter.post(
  '/sessions',
  optionalAuthenticate,
  validate({ body: initSessionSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { sessionId, visitorToken, visitorName } = req.body as z.infer<
        typeof initSessionSchema
      >;
      const userId = req.user?.userId ?? null;
      const isAdmin = req.user?.role === 'ADMIN';
      const clientIp = extractClientIp(req);

      if (sessionId) {
        const existing = await supportDb.getSession(sessionId);
        if (existing) {
          const allowed = await supportDb.verifySessionAccess(sessionId, {
            visitorToken: visitorToken ?? null,
            userId,
            isAdmin,
          });
          if (!allowed) {
            throw new ForbiddenError(
              'Invalid support session token.',
              'INVALID_SESSION_TOKEN'
            );
          }
        } else {
          const { allowed, retryAfter } =
            supportCoordinator.rateLimiter.allow(clientIp);
          if (!allowed) {
            res.setHeader('Retry-After', String(retryAfter));
            return res.status(429).json({
              success: false,
              error: {
                code: 'RATE_LIMIT_EXCEEDED',
                message: `Too many requests. Please wait ${retryAfter}s and try again.`,
              },
            });
          }
        }
      }

      const identity = await resolveUserDisplayIdentity(
        userId,
        req.user?.universityEmail ?? null
      );
      const resolvedName =
        userId && identity.fullName
          ? identity.fullName
          : visitorName || 'Visitor';

      let generatedVisitorToken: string | undefined;
      let effectiveVisitorToken = visitorToken ?? null;
      if (!userId && !effectiveVisitorToken) {
        generatedVisitorToken = crypto.randomUUID();
        effectiveVisitorToken = generatedVisitorToken;
      }

      const session = await supportDb.getOrCreateSession({
        sessionId: sessionId ?? null,
        userId,
        visitorName: resolvedName,
        visitorEmail: identity.email,
        origin: req.headers.origin || null,
        clientIp,
        visitorToken: effectiveVisitorToken,
      });
      const messages = await supportDb.getMessages(session.sessionId, 200);
      const enriched = supportCoordinator.enrichSession(session);

      supportCoordinator.broadcastToAdmins({
        type: 'session_updated',
        session: enriched,
      });

      return sendSuccess(res, {
        session: enriched,
        messages,
        ...(generatedVisitorToken ? { visitorToken: generatedVisitorToken } : {}),
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/support/sessions/:sessionId/stream (SSE)
supportRouter.get(
  '/sessions/:sessionId/stream',
  optionalAuthenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const visitorToken =
        typeof req.query.visitorToken === 'string'
          ? req.query.visitorToken
          : req.headers['x-visitor-token']
          ? String(req.headers['x-visitor-token'])
          : null;
      const visitorNameParam =
        typeof req.query.visitorName === 'string'
          ? req.query.visitorName
          : undefined;
      const userId = req.user?.userId ?? null;
      const isAdmin = req.user?.role === 'ADMIN';
      const clientIp = extractClientIp(req);

      const existing = await supportDb.getSession(sessionId);
      if (existing) {
        const allowed = await supportDb.verifySessionAccess(sessionId, {
          visitorToken,
          userId,
          isAdmin,
        });
        if (!allowed) {
          throw new ForbiddenError(
            'Invalid support session token.',
            'INVALID_SESSION_TOKEN'
          );
        }
      } else {
        const { allowed, retryAfter } =
          supportCoordinator.rateLimiter.allow(clientIp);
        if (!allowed) {
          res.setHeader('Retry-After', String(retryAfter));
          return res.status(429).json({
            success: false,
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: `Too many requests. Please wait ${retryAfter}s.`,
            },
          });
        }
      }

      const identity = await resolveUserDisplayIdentity(
        userId,
        req.user?.universityEmail ?? null
      );
      const session = await supportDb.getOrCreateSession({
        sessionId,
        userId,
        visitorName:
          userId && identity.fullName
            ? identity.fullName
            : visitorNameParam || 'Visitor',
        visitorEmail: identity.email,
        origin: req.headers.origin || null,
        clientIp,
        visitorToken,
      });

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      await supportCoordinator.registerVisitorStream(res, session);

      const heartbeat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) {
          res.write(': heartbeat\n\n');
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        supportCoordinator.unregisterVisitorStream(res, sessionId);
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/support/sessions/:sessionId/messages
supportRouter.post(
  '/sessions/:sessionId/messages',
  optionalAuthenticate,
  validate({ body: visitorMessageSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const { content, visitorToken, visitorName } = req.body as z.infer<
        typeof visitorMessageSchema
      >;
      const userId = req.user?.userId ?? null;
      const isAdmin = req.user?.role === 'ADMIN';
      const clientIp = extractClientIp(req);

      const allowed = await supportDb.verifySessionAccess(sessionId, {
        visitorToken: visitorToken ?? null,
        userId,
        isAdmin,
      });
      if (!allowed) {
        throw new ForbiddenError(
          'Invalid support session token.',
          'INVALID_SESSION_TOKEN'
        );
      }

      const rate = supportCoordinator.rateLimiter.allow(clientIp);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfter));
        return res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: `You are sending messages too quickly. Please wait ${rate.retryAfter}s and try again.`,
          },
        });
      }

      const existing = await supportDb.getSession(sessionId);
      if (!existing) {
        const identity = await resolveUserDisplayIdentity(
          userId,
          req.user?.universityEmail ?? null
        );
        await supportDb.getOrCreateSession({
          sessionId,
          userId,
          visitorName:
            userId && identity.fullName
              ? identity.fullName
              : visitorName || 'Visitor',
          visitorEmail: identity.email,
          origin: req.headers.origin || null,
          clientIp,
          visitorToken: visitorToken ?? null,
        });
      }

      const msg = await supportCoordinator.processVisitorMessage(
        sessionId,
        content
      );
      const updatedSession = await supportDb.getSession(sessionId);

      return sendCreated(res, {
        accepted: true,
        message: msg,
        session: updatedSession
          ? supportCoordinator.enrichSession(updatedSession)
          : null,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/support/sessions/:sessionId/escalate
supportRouter.post(
  '/sessions/:sessionId/escalate',
  optionalAuthenticate,
  validate({ body: visitorEscalateSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const { visitorToken, reason } = req.body as z.infer<
        typeof visitorEscalateSchema
      >;
      const userId = req.user?.userId ?? null;
      const isAdmin = req.user?.role === 'ADMIN';
      const clientIp = extractClientIp(req);

      const allowed = await supportDb.verifySessionAccess(sessionId, {
        visitorToken: visitorToken ?? null,
        userId,
        isAdmin,
      });
      if (!allowed) {
        throw new ForbiddenError(
          'Invalid support session token.',
          'INVALID_SESSION_TOKEN'
        );
      }

      const rate = supportCoordinator.rateLimiter.allow(clientIp);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfter));
        return res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: `Too many requests. Please wait ${rate.retryAfter}s.`,
          },
        });
      }

      const existing = await supportDb.getSession(sessionId);
      if (!existing) {
        const identity = await resolveUserDisplayIdentity(
          userId,
          req.user?.universityEmail ?? null
        );
        await supportDb.getOrCreateSession({
          sessionId,
          userId,
          visitorName:
            userId && identity.fullName ? identity.fullName : 'Visitor',
          visitorEmail: identity.email,
          origin: req.headers.origin || null,
          clientIp,
          visitorToken: visitorToken ?? null,
        });
      }

      const session = await supportCoordinator.escalateByVisitor(
        sessionId,
        reason || "Student clicked 'Talk to a human'"
      );
      return sendSuccess(res, { session });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/support/sessions/:sessionId/email
supportRouter.patch(
  '/sessions/:sessionId/email',
  optionalAuthenticate,
  validate({ body: visitorEmailSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const { email, visitorToken } = req.body as z.infer<
        typeof visitorEmailSchema
      >;
      const userId = req.user?.userId ?? null;
      const isAdmin = req.user?.role === 'ADMIN';

      const allowed = await supportDb.verifySessionAccess(sessionId, {
        visitorToken: visitorToken ?? null,
        userId,
        isAdmin,
      });
      if (!allowed) {
        throw new ForbiddenError(
          'Invalid support session token.',
          'INVALID_SESSION_TOKEN'
        );
      }

      const updated = await supportDb.updateVisitorEmail(sessionId, email);
      if (!updated) {
        throw new NotFoundError('Support session not found.');
      }

      supportCoordinator.broadcastSessionUpdate(updated);
      return sendSuccess(res, {
        session: supportCoordinator.enrichSession(updated),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// ADMIN TECHNICAL SUPPORT ROUTES (/api/v1/admin/support)
// Protected strictly by `authenticate` + `authorize('ADMIN')`
// ============================================================================

adminSupportRouter.use(authenticate, authorize('ADMIN'));

const adminReplySchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Reply content cannot be empty.')
    .max(MAX_SUPPORT_MESSAGE_LENGTH),
});

const adminTypingSchema = z.object({
  isTyping: z.boolean(),
});

const ingestTextSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(500_000),
  sourceType: z.enum(['text', 'markdown']).default('markdown'),
});

const ingestFileSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  content: z.string().min(1),
});

const searchKbSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  topK: z.number().int().min(1).max(20).optional().default(4),
  minSimilarity: z.number().min(0).max(1).optional(),
});

// GET /api/v1/admin/support/stream (SSE)
adminSupportRouter.get(
  '/stream',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const agentName = await resolveAdminAgentName(req.user!.userId);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      await supportCoordinator.registerAdminStream(res, agentName);

      const heartbeat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) {
          res.write(': heartbeat\n\n');
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        supportCoordinator.unregisterAdminStream(res);
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/support/sessions
adminSupportRouter.get(
  '/sessions',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawState =
        typeof req.query.state === 'string'
          ? req.query.state.trim().toUpperCase()
          : '';
      const validStates = new Set<SupportSessionState>([
        'BOT_ACTIVE',
        'WAITING_FOR_HUMAN',
        'HUMAN_ACTIVE',
      ]);
      const stateFilter = validStates.has(rawState as SupportSessionState)
        ? (rawState as SupportSessionState)
        : null;
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim() : null;
      const limit = Math.min(
        500,
        Math.max(1, Number(req.query.limit || 200) || 200)
      );
      const offset = Math.max(0, Number(req.query.offset || 0) || 0);

      const [sessions, kbStats, agentName] = await Promise.all([
        supportDb.listSessions({ state: stateFilter, search, limit, offset }),
        supportDb.getKbStats(),
        resolveAdminAgentName(req.user!.userId),
      ]);

      return sendSuccess(res, {
        sessions: sessions.map((s) => supportCoordinator.enrichSession(s)),
        kbStats,
        aiInfo: ragEngine.healthInfo(),
        agentName,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/support/sessions/:sessionId
adminSupportRouter.get(
  '/sessions/:sessionId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const session = await supportDb.getSession(sessionId);
      if (!session) {
        throw new NotFoundError('Support session not found.');
      }
      const messages = await supportDb.getMessages(sessionId, 500);
      return sendSuccess(res, {
        session: supportCoordinator.enrichSession(session),
        messages,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/support/sessions/:sessionId/takeover
adminSupportRouter.post(
  '/sessions/:sessionId/takeover',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const adminId = req.user!.userId;
      const adminName = await resolveAdminAgentName(adminId);

      const session = await supportCoordinator.takeOverSession(sessionId, {
        adminId,
        adminName,
      });
      if (!session) {
        throw new NotFoundError('Support session not found.');
      }

      await logAdminSupportAudit(
        adminId,
        'SUPPORT_TAKEOVER',
        'SUPPORT_SESSION',
        sessionId,
        { sessionId, agentName: adminName }
      );

      return sendSuccess(res, { session });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/support/sessions/:sessionId/release
adminSupportRouter.post(
  '/sessions/:sessionId/release',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const adminId = req.user!.userId;
      const adminName = await resolveAdminAgentName(adminId);

      const session = await supportCoordinator.releaseSessionToBot(sessionId, {
        adminId,
        adminName,
      });
      if (!session) {
        throw new NotFoundError('Support session not found.');
      }

      await logAdminSupportAudit(
        adminId,
        'SUPPORT_RELEASE',
        'SUPPORT_SESSION',
        sessionId,
        { sessionId, agentName: adminName }
      );

      return sendSuccess(res, { session });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/support/sessions/:sessionId/messages
adminSupportRouter.post(
  '/sessions/:sessionId/messages',
  validate({ body: adminReplySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const adminId = req.user!.userId;
      const adminName = await resolveAdminAgentName(adminId);
      const { content } = req.body as z.infer<typeof adminReplySchema>;

      const message = await supportCoordinator.sendAgentMessage(sessionId, {
        content,
        adminId,
        adminName,
      });
      if (!message) {
        throw new NotFoundError('Support session not found.');
      }

      return sendCreated(res, { message });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/support/sessions/:sessionId/typing
adminSupportRouter.post(
  '/sessions/:sessionId/typing',
  validate({ body: adminTypingSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const adminName = await resolveAdminAgentName(req.user!.userId);
      const { isTyping } = req.body as z.infer<typeof adminTypingSchema>;
      supportCoordinator.broadcastAgentTyping(sessionId, {
        adminName,
        isTyping,
      });
      return sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/support/sessions/:sessionId/suggest
adminSupportRouter.post(
  '/sessions/:sessionId/suggest',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const session = await supportDb.getSession(sessionId);
      if (!session) {
        throw new NotFoundError('Support session not found.');
      }
      const history = await supportDb.getRecentConversationHistory(
        sessionId,
        10
      );
      try {
        const suggestion = await ragEngine.suggestAgentReply(history);
        return sendSuccess(res, suggestion);
      } catch (err) {
        if (err instanceof RAGConfigurationError) {
          return res.status(503).json({
            success: false,
            error: { code: 'AI_UNCONFIGURED', message: err.message },
          });
        }
        if (err instanceof LLMProviderError) {
          return res.status(502).json({
            success: false,
            error: { code: 'LLM_PROVIDER_ERROR', message: err.message },
          });
        }
        throw err;
      }
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/admin/support/sessions/:sessionId
adminSupportRouter.delete(
  '/sessions/:sessionId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = cleanSessionId(req.params.sessionId);
      const deleted = await supportDb.deleteSession(sessionId);
      if (!deleted) {
        throw new NotFoundError('Support session not found.');
      }

      supportCoordinator.notifySessionDeleted(sessionId);

      await logAdminSupportAudit(
        req.user!.userId,
        'SUPPORT_DELETE_SESSION',
        'SUPPORT_SESSION',
        sessionId,
        { sessionId }
      );

      return sendSuccess(res, { deleted: true, sessionId });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/admin/support/kb/documents
adminSupportRouter.get(
  '/kb/documents',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [documents, stats] = await Promise.all([
        supportDb.listDocuments(),
        supportDb.getKbStats(),
      ]);
      return sendSuccess(res, {
        documents,
        stats,
        aiInfo: ragEngine.healthInfo(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/admin/support/kb/ingest/text
adminSupportRouter.post(
  '/kb/ingest/text',
  validate({ body: ingestTextSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { title, content, sourceType } = req.body as z.infer<
        typeof ingestTextSchema
      >;
      const adminId = req.user!.userId;

      const doc = await ragEngine.ingestText({
        title,
        content,
        sourceType,
        createdBy: adminId,
      });

      await supportCoordinator.notifyKbUpdated();
      await logAdminSupportAudit(
        adminId,
        'SUPPORT_KB_INGEST',
        'SUPPORT_KB',
        doc.documentId,
        { documentId: doc.documentId, title: doc.title, chunkCount: doc.chunkCount }
      );

      return sendCreated(res, { document: doc });
    } catch (err) {
      if (err instanceof LLMProviderError) {
        return res.status(502).json({
          success: false,
          error: { code: 'LLM_PROVIDER_ERROR', message: err.message },
        });
      }
      if (err instanceof Error && /empty|chunks/i.test(err.message)) {
        return next(new BadRequestError(err.message));
      }
      next(err);
    }
  }
);

// POST /api/v1/admin/support/kb/ingest/file
adminSupportRouter.post(
  '/kb/ingest/file',
  validate({ body: ingestFileSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { fileName, content } = req.body as z.infer<
        typeof ingestFileSchema
      >;
      if (Buffer.byteLength(content, 'utf8') > MAX_KB_UPLOAD_BYTES) {
        throw new BadRequestError('File exceeds maximum allowed size of 5 MB.');
      }

      const adminId = req.user!.userId;
      const doc = await ragEngine.ingestFile({
        filename: fileName,
        content,
        createdBy: adminId,
      });

      await supportCoordinator.notifyKbUpdated();
      await logAdminSupportAudit(
        adminId,
        'SUPPORT_KB_INGEST',
        'SUPPORT_KB',
        doc.documentId,
        { documentId: doc.documentId, title: doc.title, chunkCount: doc.chunkCount }
      );

      return sendCreated(res, { document: doc });
    } catch (err) {
      if (err instanceof LLMProviderError) {
        return res.status(502).json({
          success: false,
          error: { code: 'LLM_PROVIDER_ERROR', message: err.message },
        });
      }
      if (
        err instanceof Error &&
        /supported|empty|chunks/i.test(err.message)
      ) {
        return next(new BadRequestError(err.message));
      }
      next(err);
    }
  }
);

// POST /api/v1/admin/support/kb/search
adminSupportRouter.post(
  '/kb/search',
  validate({ body: searchKbSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { query, topK, minSimilarity } = req.body as z.infer<
        typeof searchKbSchema
      >;
      const chunks = await ragEngine.retrieve(query, {
        topK,
        minSimilarity,
      });
      return sendSuccess(res, {
        query,
        results: chunks.map((c) => ({
          chunkId: c.chunkId,
          documentId: c.documentId,
          documentTitle: c.documentTitle,
          chunkIndex: c.chunkIndex,
          score: Number(c.score.toFixed(4)),
          excerpt: c.content.slice(0, 180),
          content: c.content,
        })),
      });
    } catch (err) {
      if (err instanceof LLMProviderError) {
        return res.status(502).json({
          success: false,
          error: { code: 'LLM_PROVIDER_ERROR', message: err.message },
        });
      }
      next(err);
    }
  }
);

// DELETE /api/v1/admin/support/kb/documents/:documentId
adminSupportRouter.delete(
  '/kb/documents/:documentId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const documentId = req.params.documentId;
      if (!UUID_RE.test(documentId)) {
        throw new ValidationError('Invalid documentId.', [
          { field: 'documentId', issue: 'Must be a valid UUID' },
        ]);
      }

      const deleted = await supportDb.deleteDocument(documentId);
      if (!deleted) {
        throw new NotFoundError('Knowledge base document not found.');
      }

      await supportCoordinator.notifyKbUpdated();
      await logAdminSupportAudit(
        req.user!.userId,
        'SUPPORT_KB_DELETE',
        'SUPPORT_KB',
        documentId,
        { documentId }
      );

      return sendSuccess(res, { deleted: true, documentId });
    } catch (err) {
      next(err);
    }
  }
);
