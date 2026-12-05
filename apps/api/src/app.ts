import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './env.js';
import { get } from './db/index.js';
import { loadSession } from './lib/session.js';
import { forbidden, errorHandler, notFoundHandler } from './lib/errors.js';
import authRouter from './routes/auth.js';
import catalogRouter from './routes/catalog.js';
import reviewsRouter from './routes/reviews.js';
import bespokeRouter from './routes/bespoke.js';
import checkoutRouter from './routes/checkout.js';
import accountRouter from './routes/account.js';
import { tryonRouter, mediaHandler } from './routes/tryon.js';
import adminRouter from './routes/admin/index.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  if (env.TRUST_PROXY) {
    const value = Number(env.TRUST_PROXY);
    app.set('trust proxy', Number.isNaN(value) ? env.TRUST_PROXY : value);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: false,
      crossOriginEmbedderPolicy: false
    })
  );
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  app.use((req, _res, next) => {
    req.clientIp = req.ip ?? 'unknown';
    next();
  });

  const allowedOrigins = new Set([env.WEB_ORIGIN]);
  if (env.NODE_ENV !== 'production') {
    allowedOrigins.add('http://localhost:5173');
    allowedOrigins.add('http://127.0.0.1:5173');
  }

  app.use((req, _res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const origin = req.headers.origin;
    if (!origin || allowedOrigins.has(origin)) return next();
    next(forbidden('This request came from an origin the atelier does not allow.'));
  });

  app.use((req, _res, next) => {
    const user = loadSession(req);
    if (user) req.user = user;
    next();
  });

  app.get('/api/health', (_req, res) => {
    try {
      get<{ ok: number }>('SELECT 1 AS ok');
    } catch {
      res.status(503).json({ status: 'degraded', service: 'legacy-leather-house-api', time: new Date().toISOString() });
      return;
    }
    res.json({ status: 'ok', service: 'legacy-leather-house-api', time: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api', reviewsRouter);
  app.use('/api', bespokeRouter);
  app.use('/api', checkoutRouter);
  app.use('/api', accountRouter);
  app.use('/api', tryonRouter);
  app.use('/api/admin', adminRouter);
  app.use('/media', mediaHandler);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
