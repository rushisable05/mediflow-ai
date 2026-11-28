import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  FRONTEND_URL: z.string().min(1).default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .default('postgresql://mediflow:mediflow_secret@localhost:5432/mediflow_db?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev_session_secret_change_in_production_64_chars_minimum'),
  CSRF_SECRET: z
    .string()
    .min(16)
    .default('dev_csrf_secret_change_in_production_64_chars_minimum_123'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
  SENDGRID_API_KEY: z.string().optional().default(''),
  SENDGRID_FROM_EMAIL: z.string().email().default('clinic@example.com'),
  SENDGRID_FROM_NAME: z.string().default('MediFlow Clinic'),
  SENDGRID_INBOUND_WEBHOOK_TOKEN: z.string().optional().default(''),
  GMAIL_IMAP_USER: z.string().optional().default(''),
  GMAIL_IMAP_APP_PASSWORD: z.string().optional().default(''),
  SENTRY_DSN_BACKEND: z.string().optional().default(''),
  SENTRY_RELEASE: z.string().default('mediflow-ai@1.0.0'),
  JITSI_DOMAIN: z.string().default('meet.jit.si'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
