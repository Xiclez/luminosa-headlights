import { z } from "zod";

const Env = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string(),
  REDIS_URL: z.string().default("redis://redis:6379"),

  // where the public site and the admin panel live (used for redirects / links)
  PUBLIC_URL: z.string().url().default("http://localhost:8080"),
  ADMIN_URL: z.string().url().default("http://localhost:8080/admin"),
  CORS_ORIGINS: z.string().default(""),
  DEFAULT_TENANT_SLUG: z.string().default("luminosa"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 chars"),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "ENCRYPTION_KEY must be 32 bytes hex (openssl rand -hex 32)"),
  // admin sessions: the access JWT lives 10 min; the refresh session expires after 10 min without activity
  ACCESS_TOKEN_TTL: z.string().default("10m"),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).default(10),

  // Evolution API (WhatsApp)
  EVOLUTION_URL: z.string().default("http://evolution:8080"),
  EVOLUTION_API_KEY: z.string().default(""),
  EVOLUTION_WEBHOOK_SECRET: z.string().default(""),
  API_INTERNAL_URL: z.string().default("http://api:3000"),

  // Stripe — the PLATFORM account. Tenants connect their own accounts through Connect.
  STRIPE_SECRET_KEY: z.string().default(""),
  STRIPE_PUBLISHABLE_KEY: z.string().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().default(""),

  // PayPal partner app (optional — tenants can also paste their own REST credentials)
  PAYPAL_API_BASE_SANDBOX: z.string().default("https://api-m.sandbox.paypal.com"),
  PAYPAL_API_BASE_LIVE: z.string().default("https://api-m.paypal.com"),

  // Google OAuth app of the PLATFORM (Gmail API, scope gmail.send). Each business connects its own Gmail.
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),

  // uploaded photos/videos for the public site; Caddy serves this folder at /media
  MEDIA_DIR: z.string().default("/data/media"),
});

export const env = Env.parse(process.env);
export const isProd = env.NODE_ENV === "production";
