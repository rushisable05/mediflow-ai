import { initBackendSentry } from './config/sentry';
initBackendSentry();

import { createApp } from './app';
import { ensureDatabaseReady } from './config/bootstrap';
import { env } from './config/env';
import { getRedisClient } from './config/redis';
import { startWorkers } from './workers';
import { startGmailImapPoller } from './modules/email/imap-sync.service';

async function startServer() {
  await ensureDatabaseReady();

  const app = createApp();

  const redis = getRedisClient();
  if (redis) {
    redis.connect().catch(() => {
      console.warn('[Redis] Connection unavailable; running with fallback session/queue mode.');
    });
    startWorkers();
  }

  startGmailImapPoller();

  app.listen(env.PORT, () => {
    console.log(`[MediFlow API] Running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });
}

startServer();
