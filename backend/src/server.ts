import { initBackendSentry } from './config/sentry';
initBackendSentry();

import { createApp } from './app';
import { env } from './config/env';
import { getRedisClient } from './config/redis';
import { startWorkers } from './workers';

const app = createApp();

const redis = getRedisClient();
if (redis) {
  redis.connect().catch(() => {
    console.warn('[Redis] Connection unavailable; running with fallback session/queue mode.');
  });
  startWorkers();
}

app.listen(env.PORT, () => {
  console.log(`[MediFlow API] Running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
