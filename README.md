# Luminosa Platform

Multi-tenant booking + CRM platform for mobile service businesses. Luminosa Headlight Restoration is tenant #1.

```
                     ┌──────────────── caddy (HTTPS, custom domains) ────────────────┐
  customers ──────▶  │  /           public site (apps/web)                           │
  team      ──────▶  │  /admin      admin CRM (apps/admin, React)                     │
                     │  /api/*  ──▶ api (Fastify) ◀── Stripe / PayPal webhooks       │
                     └──────────────────────┬─────────────────────────────────────────┘
                                            │
          postgres ◀── api, worker ──▶ redis (BullMQ queues + live events)
                                            │
                       evolution (WhatsApp gateway) ◀─▶ business phone
```

| Path | What |
| --- | --- |
| `apps/web` | Public bilingual site (3D hero, pricing, booking). Talks to `/api/public`. |
| `apps/admin` | Admin panel: sales dashboard, agenda (day/week/month), WhatsApp inbox, customers, campaigns, team & permissions, settings. |
| `apps/api` | API + worker (same image). Prisma/Postgres, BullMQ/Redis, Stripe Connect, PayPal, Evolution API. |
| `infra/` | Caddyfile, Caddy image (serves web + built admin), Postgres init. |

## Features

- **Auth**: email + password (argon2id), JWT access tokens (10 min) + rotating httpOnly refresh cookie; sessions end after 10 min of inactivity (`SESSION_IDLE_MINUTES`), lockout after 5 failed attempts, refresh-token reuse detection.
- **MFA**: TOTP — Google Authenticator, Microsoft Authenticator, Authy, 1Password. 8 single-use recovery codes. Admins can reset a user's MFA.
- **Users & permissions**: roles Owner / Admin / Manager / Agent / Technician with per-user grants and revocations. Technicians only see their own jobs. Audit log.
- **WhatsApp (Evolution API)**: link the business number by QR or 8-digit pairing code from *Ajustes → WhatsApp*; unlink and switch numbers any time. Inbound chats land in the inbox live (SSE).
- **Availability**: weekly working hours painted on a grid (Ajustes → Disponibilidad) — straight or split shifts per day; appointment start times are generated from the shifts and the appointment length — plus exceptions — block whole days or a time range across a date range, no reason required. Blocked time disappears from the public calendar; existing appointments inside a new block are listed so the owner can reschedule them (they are not cancelled automatically). Blocks show in the Agenda.
- **Automations**: confirmation on deposit, reminder 24 h before, "on the way", invoice on completion, review request 2 h later, cancellation notice. Editable EN/ES templates; sent in the customer's language.
- **Campaigns**: promotions/announcements to existing customers, filtered by tag, language, past service, or "hasn't visited in N days". Throttled 6–15 s per message; STOP/BAJA replies opt out automatically.
- **Payments**:
  - **Stripe Connect** (Accounts v2, direct charges): the owner clicks *Conectar Stripe* and finishes on Stripe's hosted onboarding — no keys pasted. Payment Element shows card, Apple Pay, Google Pay, Link and **Cash App Pay**. Optional platform fee per payment (`application_fee_amount`, set by the superadmin).
  - **PayPal + Venmo**: tenant pastes their PayPal REST app credentials (encrypted with AES-256-GCM). PayPal buttons show Venmo to eligible US buyers.
  - **On-site**: record cash / Zelle / terminal balances from the booking so revenue is complete.
- **Sales dashboard**: gross, processor fees (real numbers from Stripe balance transactions and PayPal's seller breakdown), platform fees, refunds, net, by day / method / processor, outstanding balance to collect.

## Run locally

```bash
cp .env.example .env
# fill JWT_SECRET, ENCRYPTION_KEY, EVOLUTION_API_KEY, EVOLUTION_WEBHOOK_SECRET (openssl rand -hex 32 each),
# POSTGRES_PASSWORD, SEED_OWNER_PASSWORD
docker compose up -d --build
```

Open https://localhost (accept the local certificate) and https://localhost/admin.

Frontend dev with hot reload: `docker compose up -d postgres redis evolution`, then `npm run dev` in `apps/api` (with a local `.env`), `apps/admin` (Vite on :5174, proxies `/api`), and serve `apps/web` with any static server.

### Demo data

```bash
docker compose exec api npm run db:demo
```
Adds ~40 customers, ~3 months of history with payments and fees, upcoming appointments, WhatsApp chats, campaigns, two time-off blocks and three staff users (`carlos|jess|maria@demo.luminosa.test`, password `DemoPass-2026`). Re-running replaces the previous demo data. Don't run it in production.

### Database changes

```bash
cd apps/api
npx prisma migrate dev --name what_changed   # creates prisma/migrations/...
```
Migrations are applied automatically when the `api` container starts.

## Deploy (VPS)

1. Ubuntu VPS (2 vCPU / 4 GB is plenty to start), install Docker.
2. DNS: `A` record for the domain (and `www`) → VPS IP.
3. `git clone`, `cp .env.example .env`, set `SITE_ADDRESS="luminosaheadlights.com, www.luminosaheadlights.com"`, `PUBLIC_URL=https://luminosaheadlights.com`, `SEED_TENANT_DOMAINS=luminosaheadlights.com,www.luminosaheadlights.com`, and the secrets.
4. `docker compose up -d --build`. Caddy gets the TLS certificates.
5. Stripe (platform account, Connect enabled): add webhook endpoint `https://DOMAIN/api/webhooks/stripe` listening to **connected accounts** events `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`, `account.updated`; put its signing secret in `STRIPE_WEBHOOK_SECRET`. Register the domain for Apple Pay in Stripe.
6. Gmail (customer emails): in Google Cloud create a project, enable the **Gmail API**, configure the OAuth consent screen (scopes `gmail.send`, `openid`, `email`) and create an OAuth client of type *Web application* with redirect URI `https://DOMAIN/api/admin/integrations/gmail/callback`. Put the client in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. While the consent screen is in *Testing*, add the business Gmail as a test user — Google then expires the connection every 7 days; publish/verify the app for a permanent one.
7. SMS (Twilio): nothing to configure on the server — each business connects its **own** Twilio account in *Ajustes → Conexiones → SMS* (Account SID + Auth Token, stored encrypted), then picks the sending number. We set that number's incoming-SMS webhook to `https://DOMAIN/api/webhooks/twilio/sms/<tenantId>` automatically; delivery receipts come back on `/api/webhooks/twilio/status/<tenantId>`. Both are verified with `X-Twilio-Signature`, so `PUBLIC_URL` must be the exact public https origin. For US texting the number needs **A2P 10DLC** registration (Brand + "Customer Care / Account Notifications" campaign) in the Twilio console; if the number sits in a Messaging Service, set its *Incoming Messages* to **Defer to sender's webhook**.
8. Log in at `/admin`, enable MFA, connect Gmail and Twilio (Ajustes → Conexiones), Stripe/PayPal and optionally WhatsApp. Upload photos/videos in **Galería**.
9. Backups: `docker compose exec postgres pg_dump -U luminosa luminosa | gzip > backup-$(date +%F).sql.gz` on a cron, copied off-server. Uploaded media lives in the `media_data` volume — back it up too.

### More businesses (multi-tenant)

As superadmin: `POST /api/admin/platform/tenants` with slug, name, domains and the owner's credentials. The business points its domain at the server; Caddy issues the certificate on demand once the domain is registered to a tenant.

## Notes & limits

- Customers pick how they get confirmations/reminders (text or email); messages go to that channel first and fall back to whatever else is connected. SMS has no provider yet (`apps/api/src/services/sms.ts`) — Google Voice has no API; the options are Twilio/Telnyx (A2P 10DLC registration) or an Android SMS gateway. Promotional campaigns never go by email (no one-click unsubscribe yet).
- Videos are transcoded by the worker with ffmpeg (H.264 MP4, ≤1280px, faststart) so iPhone HEVC `.mov` files play everywhere.

- Evolution API drives a regular WhatsApp account (unofficial, via Baileys). Fine for transactional messages and moderate campaigns, but WhatsApp can ban numbers that blast promotions. For large marketing volume, Evolution also supports the official WhatsApp Cloud API as an integration type.
- PayPal "Connect with PayPal" (partner referrals) requires PayPal partner approval; until then each business uses its own REST app credentials.
- Payment confirmation is webhook-driven for Stripe; PayPal captures server-side on approval.
