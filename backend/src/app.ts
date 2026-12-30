import express, { Application } from 'express';
import compression from 'compression';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import { db } from './config/db.js';
import { isSupabaseAuthEnabled } from './config/supabase.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { ForbiddenError } from './utils/errors.js';
import { sendSuccess } from './utils/response.js';
import { recordSystemEvent } from './modules/moderation/system-logger.service.js';

import authRouter from './modules/auth/auth.routes.js';
import profilesRouter from './modules/profiles/profiles.routes.js';
import {
  departmentsRouter,
  coursesRouter,
  classGroupsRouter,
} from './modules/academic/academic.routes.js';
import clubsRouter from './modules/clubs/clubs.routes.js';
import eventsRouter from './modules/events/events.routes.js';
import postsRouter from './modules/posts/posts.routes.js';
import {
  reportsRouter,
  adminRouter,
} from './modules/moderation/moderation.routes.js';
import uploadsRouter from './modules/uploads/uploads.routes.js';
import notificationsRouter from './modules/notifications/notifications.routes.js';
import bookmarksRouter from './modules/bookmarks/bookmarks.routes.js';
import chatRouter from './modules/chat/chat.routes.js';
import {
  supportRouter,
  adminSupportRouter,
} from './modules/support/support.routes.js';

function resolveFrontendDir(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../../frontend'),
    path.resolve(currentDir, '../../../../frontend'),
    path.resolve(process.cwd(), '../frontend'),
  ];
  return (
    candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || null
  );
}

interface SupportWidgetCache {
  path: string;
  mtimeMs: number;
  content: Buffer;
  etag: string;
  lastModified: string;
}

let supportWidgetCache: SupportWidgetCache | null = null;

function resolveSupportWidgetPath(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../../frontend/js/components/support-widget.js'),
    path.resolve(currentDir, '../../../../frontend/js/components/support-widget.js'),
    path.resolve(process.cwd(), '../frontend/js/components/support-widget.js'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export function createApp(): Application {
  const app = express();

  if (env.trustProxy) {
    app.set('trust proxy', env.trustProxy);
  }

  // Security headers with CSP supporting static frontend Tailwind Play CDN & Lucide CDN
  const connectSources = new Set<string>([
    "'self'",
    'http://localhost:5000',
    'http://127.0.0.1:5000',
    'https://*.supabase.co',
    ...env.corsOrigins.filter((o) => o !== '*'),
  ]);
  if (env.supabaseUrl) {
    connectSources.add(env.supabaseUrl);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            'https://cdn.tailwindcss.com',
            'https://unpkg.com',
          ],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://cdn.tailwindcss.com',
            'https://fonts.googleapis.com',
          ],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          fontSrc: ["'self'", 'data:', 'https:', 'https://fonts.gstatic.com'],
          frameSrc: ["'self'", 'blob:', 'https:'],
          connectSrc: Array.from(connectSources),
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
    })
  );

  // CORS configuration for Frontend integration
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          env.corsOrigins.includes('*') ||
          env.corsOrigins.includes(origin) ||
          env.nodeEnv !== 'production'
        ) {
          return callback(null, true);
        }
        return callback(
          new ForbiddenError(`Origin ${origin} not allowed by CORS`)
        );
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    })
  );

  // Gzip compression for JSON API payloads and static assets (skip SSE streams)
  app.use(
    compression({
      filter: (req, res) =>
        !req.path.endsWith('/stream') && compression.filter(req, res),
    })
  );

  // Rate limiting (disabled in automated test environment)
  if (env.nodeEnv !== 'test') {
    const rateLimitMessage = {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests, please try again later.',
      },
    };

    const apiLimiter = rateLimit({
      windowMs: env.rateLimitWindowMs,
      max: env.rateLimitMaxRequests,
      standardHeaders: true,
      legacyHeaders: false,
      message: rateLimitMessage,
      handler: (req, res, _next, options) => {
        void recordSystemEvent({
          level: 'WARN',
          category: 'RATE_LIMIT',
          eventType: 'RATE_LIMIT_EXCEEDED',
          statusCode: 429,
          method: req.method,
          path: req.originalUrl,
          userId: req.user?.userId ?? null,
          rawIp: req.ip,
          message: 'API rate limit exceeded',
        });
        res.status(options.statusCode).json(options.message);
      },
    });
    app.use(env.apiPrefix, apiLimiter);

    const authLimiter = rateLimit({
      windowMs: env.rateLimitWindowMs,
      max: env.authRateLimitMaxRequests,
      standardHeaders: true,
      legacyHeaders: false,
      message: rateLimitMessage,
      handler: (req, res, _next, options) => {
        void recordSystemEvent({
          level: 'WARN',
          category: 'RATE_LIMIT',
          eventType: 'RATE_LIMIT_EXCEEDED',
          statusCode: 429,
          method: req.method,
          path: req.originalUrl,
          userId: req.user?.userId ?? null,
          rawIp: req.ip,
          message: 'Auth rate limit exceeded',
        });
        res.status(options.statusCode).json(options.message);
      },
    });
    app.use(`${env.apiPrefix}/auth/login`, authLimiter);
    app.use(`${env.apiPrefix}/auth/register`, authLimiter);
    app.use(`${env.apiPrefix}/auth/verify-otp`, authLimiter);
    app.use(`${env.apiPrefix}/auth/resend-otp`, authLimiter);
    app.use(`${env.apiPrefix}/auth/forgot-password`, authLimiter);
    app.use(`${env.apiPrefix}/auth/reset-password`, authLimiter);
    app.use(`${env.apiPrefix}/auth/refresh-token`, authLimiter);
  }

  // Body parsers (skip raw binary presigned PUT route so payloads are never pre-parsed)
  const jsonParser = express.json({ limit: '5mb' });
  const urlencodedParser = express.urlencoded({ extended: true, limit: '5mb' });
  const uploadPutPrefix = `${env.apiPrefix}/uploads/put/`;

  app.use((req, res, next) => {
    if (req.path.startsWith(uploadPutPrefix)) return next();
    return jsonParser(req, res, next);
  });
  app.use((req, res, next) => {
    if (req.path.startsWith(uploadPutPrefix)) return next();
    return urlencodedParser(req, res, next);
  });

  // Block direct static access to private club chat upload folders
  fs.mkdirSync(env.uploadStorageDir, { recursive: true });
  app.use('/uploads', (req, _res, next) => {
    const cleanPath = (req.path || '').toLowerCase();
    if (
      cleanPath === '/_private' ||
      cleanPath.startsWith('/_private/') ||
      cleanPath === '/club_chat' ||
      cleanPath.startsWith('/club_chat/')
    ) {
      return next(
        new ForbiddenError(
          'Private club chat files require authenticated club membership.',
          'CLUB_FILE_FORBIDDEN'
        )
      );
    }
    return next();
  });
  app.use('/uploads', express.static(env.uploadStorageDir));

  // API info & Healthcheck endpoints
  const infoHandler = (_req: express.Request, res: express.Response) => {
    return sendSuccess(res, {
      service: 'Almaarefa Network Backend API',
      version: '1.0.0',
      status: 'running',
      health: `${env.apiPrefix}/health`,
      databaseMode: db.getMode(),
      authMode: isSupabaseAuthEnabled() ? 'supabase' : 'local',
      rlsEnforced: db.isRlsEnforced(),
    });
  };
  app.get(env.apiPrefix, infoHandler);

  const healthHandler = (_req: express.Request, res: express.Response) => {
    return sendSuccess(res, {
      service: 'Almaarefa Network Backend API',
      version: '1.0.0',
      status: 'healthy',
      databaseMode: db.getMode(),
      authMode: isSupabaseAuthEnabled() ? 'supabase' : 'local',
      rlsEnforced: db.isRlsEnforced(),
      timestamp: new Date().toISOString(),
    });
  };
  app.get('/health', healthHandler);
  app.get(`${env.apiPrefix}/health`, healthHandler);

  // Mount API v1 domain routers
  const api = express.Router();
  api.use('/auth', authRouter);
  api.use('/profiles', profilesRouter);
  api.use('/departments', departmentsRouter);
  api.use('/courses', coursesRouter);
  api.use('/class-groups', classGroupsRouter);
  api.use('/clubs', clubsRouter);
  api.use('/events', eventsRouter);
  api.use('/posts', postsRouter);
  api.use('/reports', reportsRouter);
  api.use('/admin', adminRouter);
  api.use('/uploads', uploadsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/bookmarks', bookmarksRouter);
  api.use('/chats', chatRouter);
  api.use('/support', supportRouter);
  api.use('/admin/support', adminSupportRouter);

  app.use(env.apiPrefix, api);

  // Serve embeddable Shadow DOM support widget script (/widget.js) with in-memory mtime & ETag caching
  app.get('/widget.js', async (req, res, next) => {
    try {
      const widgetPath = resolveSupportWidgetPath();
      if (!widgetPath) {
        return res.status(404).send('Support widget not found.');
      }

      const stat = await fs.promises.stat(widgetPath);
      if (
        !supportWidgetCache ||
        supportWidgetCache.path !== widgetPath ||
        supportWidgetCache.mtimeMs !== stat.mtimeMs
      ) {
        const content = await fs.promises.readFile(widgetPath);
        const digest = crypto
          .createHash('sha256')
          .update(content)
          .digest('hex')
          .slice(0, 16);
        supportWidgetCache = {
          path: widgetPath,
          mtimeMs: stat.mtimeMs,
          content,
          etag: `"${digest}"`,
          lastModified: stat.mtime.toUTCString(),
        };
      }

      res.setHeader('ETag', supportWidgetCache.etag);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Last-Modified', supportWidgetCache.lastModified);
      const inm = String(req.headers['if-none-match'] || '').trim();
      if (inm && inm.replace(/^W\//, '') === supportWidgetCache.etag) {
        return res.status(304).end();
      }
      res.type('application/javascript; charset=utf-8');
      return res.send(supportWidgetCache.content);
    } catch (err) {
      return next(err);
    }
  });

  // Optionally serve the static Vanilla JS frontend directly from Express
  const frontendDir =
    env.serveFrontend && env.nodeEnv !== 'test' ? resolveFrontendDir() : null;
  if (frontendDir) {
    app.use(
      express.static(frontendDir, {
        index: 'index.html',
        etag: true,
        maxAge: env.nodeEnv === 'production' ? '1h' : 0,
        setHeaders: (res, filePath) => {
          if (filePath.toLowerCase().endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get(
      ['/profile', '/profile/:userId', '/clubs', '/clubs/:clubId'],
      (_req, res) => {
        res.sendFile(path.join(frontendDir, 'index.html'));
      }
    );
  } else {
    app.get('/', infoHandler);
  }

  // 404 & Central Error Handlers
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
