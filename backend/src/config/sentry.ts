import * as Sentry from '@sentry/node';
import { env } from './env';

export function initBackendSentry(): void {
  if (!env.SENTRY_DSN_BACKEND) return;

  Sentry.init({
    dsn: env.SENTRY_DSN_BACKEND,
    environment: env.NODE_ENV,
    release: env.SENTRY_RELEASE,
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.2 : 1.0,
    beforeSend(event) {
      if (event.request?.headers) {
        delete event.request.headers.cookie;
        delete event.request.headers.authorization;
        delete event.request.headers['x-csrf-token'];
      }
      if (event.request?.data && typeof event.request.data === 'object') {
        const scrubbed = { ...(event.request.data as Record<string, unknown>) };
        for (const sensitiveKey of ['password', 'temporaryPassword', 'clinicalNotes', 'prescription']) {
          if (sensitiveKey in scrubbed) scrubbed[sensitiveKey] = '[REDACTED]';
        }
        event.request.data = scrubbed;
      }
      return event;
    },
  });
}

export { Sentry };
