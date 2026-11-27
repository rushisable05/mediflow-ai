# MediFlow AI — Deployment & External Services Guide

## 1. Running with Docker Compose
```bash
cp .env.example .env
# Edit .env with your production secrets and API keys
docker compose up -d --build
```
- **Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:5000/api/health`
- **Apply Partial Unique Index (after first migration):**
  ```bash
  docker compose exec backend npx prisma db execute --file prisma/constraints.sql
  docker compose exec backend npm run prisma:seed
  ```

## 2. External Service Configuration
- **OpenAI:** Set `OPENAI_API_KEY` and `OPENAI_MODEL=gpt-4o-mini`.
- **SendGrid:** Set `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, and configure SendGrid Inbound Parse to POST to `https://<your-domain>/api/email/webhooks/inbound?token=<SENDGRID_INBOUND_WEBHOOK_TOKEN>`.
- **Sentry:** Set `SENTRY_DSN_BACKEND` and `SENTRY_DSN_FRONTEND` (as `VITE_SENTRY_DSN` build arg).
- **Jitsi Meet:** Defaults to `meet.jit.si` (or set `JITSI_DOMAIN` to your self-hosted Jitsi instance).

## 3. PostgreSQL Backup Command
```bash
docker compose exec postgres pg_dump -U mediflow mediflow_db > backup_$(date +%F).sql
```
