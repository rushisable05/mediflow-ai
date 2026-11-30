import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import { RedisStore } from 'connect-redis';
import { env } from './config/env';
import { getRedisClient } from './config/redis';
import { Sentry } from './config/sentry';

import authRoutes from './modules/auth/auth.routes';
import staffRoutes from './modules/staff/staff.routes';
import clinicRoutes from './modules/clinic/clinic.routes';
import consultationsRoutes from './modules/consultations/consultations.routes';
import appointmentsRoutes from './modules/appointments/appointments.routes';
import patientsRoutes from './modules/patients/patients.routes';
import aiRoutes from './modules/ai/ai.routes';
import emailRoutes from './modules/email/email.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';
import queueRoutes from './modules/queue/queue.routes';
import videoRoutes from './modules/video/video.routes';
import analyticsRoutes from './modules/analytics/analytics.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  const allowedOrigins = env.FRONTEND_URL.split(',').map((u) => u.trim().replace(/\/$/, ''));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const cleanOrigin = origin.replace(/\/$/, '');
        if (
          allowedOrigins.includes(cleanOrigin) ||
          cleanOrigin.endsWith('.vercel.app')
        ) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const isCrossSiteProd =
    env.NODE_ENV === 'production' && env.FRONTEND_URL.startsWith('https://');
  const redis = getRedisClient();
  const sessionConfig: session.SessionOptions = {
    name: 'mediflow.sid',
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: isCrossSiteProd ? 'none' : 'lax',
      secure: isCrossSiteProd,
      maxAge: 8 * 60 * 60 * 1000, // 8 hours
    },
  };

  if (redis) {
    sessionConfig.store = new RedisStore({
      client: redis,
      prefix: 'mediflow:sess:',
    });
  }

  app.use(session(sessionConfig));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'mediflow-backend',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/health/sentry-test', (_req: Request, res: Response) => {
    if (env.NODE_ENV === 'production') {
      res.status(403).json({ error: 'Disabled in production' });
      return;
    }
    const testErr = new Error('Controlled MediFlow Sentry Backend Verification Error');
    Sentry.captureException(testErr);
    res.status(500).json({ error: testErr.message, sentryCaptured: Boolean(env.SENTRY_DSN_BACKEND) });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/clinic', clinicRoutes);
  app.use('/api/consultations', consultationsRoutes);
  app.use('/api/appointments', appointmentsRoutes);
  app.use('/api/patients', patientsRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/email', emailRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/queue', queueRoutes);
  app.use('/api/video', videoRoutes);
  app.use('/api/analytics', analyticsRoutes);

  if (env.SENTRY_DSN_BACKEND) {
    Sentry.setupExpressErrorHandler(app);
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not Found' });
  });

  app.use((err: Error & { statusCode?: number; status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.statusCode ?? err.status ?? 500;
    if (status >= 500) {
      console.error('[Unhandled Error]', err.message);
    }
    res.status(status).json({
      error: status >= 500 && env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message,
    });
  });

  return app;
}
