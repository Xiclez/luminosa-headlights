import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";
import { ZodError } from "zod";
import { env, isProd } from "./config.ts";
import { db } from "./lib/db.ts";
import { redis } from "./lib/redis.ts";
import { HttpError } from "./lib/auth.ts";
import authRoutes from "./routes/auth.ts";
import publicRoutes from "./routes/public.ts";
import webhookRoutes from "./routes/webhooks.ts";
import crmRoutes from "./routes/crm.ts";
import financeRoutes from "./routes/finance.ts";
import settingsRoutes from "./routes/settings.ts";
import userRoutes from "./routes/users.ts";
import eventRoutes from "./routes/events.ts";
import platformRoutes from "./routes/platform.ts";
import availabilityRoutes from "./routes/availability.ts";
import mediaRoutes from "./routes/media.ts";
import { VIDEO_MAX_BYTES } from "./services/media.ts";

const app = Fastify({
  logger: { level: isProd ? "info" : "debug", redact: ["req.headers.authorization", "req.headers.cookie"] },
  trustProxy: true, // behind Caddy
  bodyLimit: 1_000_000,
});

await app.register(helmet, { contentSecurityPolicy: false }); // CSP is set by Caddy for the static apps
await app.register(cookie);
await app.register(cors, {
  origin: env.CORS_ORIGINS ? env.CORS_ORIGINS.split(",").map((s) => s.trim()) : false,
  credentials: true,
});
await app.register(rateLimit, { global: true, max: 300, timeWindow: "1 minute", redis });
await app.register(multipart, { limits: { fileSize: VIDEO_MAX_BYTES, files: 1, fields: 5 } }); // photo/video uploads (admin)

app.setErrorHandler((err, req, rep) => {
  if (err instanceof ZodError) return rep.code(400).send({ error: "Invalid input", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  if (err instanceof HttpError) return rep.code(err.statusCode).send({ error: err.message, code: err.code });
  const status = (err as { statusCode?: number }).statusCode;
  if (status && status < 500) return rep.code(status).send({ error: (err as Error).message });
  req.log.error(err);
  return rep.code(500).send({ error: "Something went wrong" });
});

app.get("/api/health", async () => {
  await db.$queryRaw`SELECT 1`;
  return { ok: true, redis: redis.status };
});

await app.register(authRoutes, { prefix: "/api/auth" });
await app.register(publicRoutes, { prefix: "/api/public" });
await app.register(webhookRoutes, { prefix: "/api/webhooks" });
await app.register(async (admin) => {
  await admin.register(crmRoutes);
  await admin.register(financeRoutes);
  await admin.register(settingsRoutes);
  await admin.register(userRoutes);
  await admin.register(eventRoutes);
  await admin.register(availabilityRoutes);
  await admin.register(mediaRoutes);
  await admin.register(platformRoutes, { prefix: "/platform" });
}, { prefix: "/api/admin" });

const close = async () => { await app.close(); await db.$disconnect(); redis.disconnect(); process.exit(0); };
process.on("SIGTERM", close);
process.on("SIGINT", close);

await app.listen({ port: env.PORT, host: "0.0.0.0" });
