import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { HttpError } from "../lib/auth.ts";
import { verifyAccess } from "../lib/jwt.ts";
import { env } from "../config.ts";

/**
 * Server-Sent Events: new WhatsApp messages, bookings, payments and QR updates arrive live in the panel.
 * EventSource can't set headers, so the access token comes as a query param (short-lived JWT).
 */
export default async function eventRoutes(app: FastifyInstance) {
  app.get("/events", async (req, rep) => {
    const { token, tenant } = req.query as { token?: string; tenant?: string };
    const auth = await verifyAccess(token ?? "").catch(() => { throw new HttpError(401, "Not authenticated"); });
    const tid = auth.tid ?? (auth.role === "SUPERADMIN" ? tenant : null);
    if (!tid) throw new HttpError(400, "No tenant");

    rep.raw.writeHead(200, {
      "content-type": "text/event-stream", "cache-control": "no-cache, no-transform",
      connection: "keep-alive", "x-accel-buffering": "no",
    });
    const sub = new Redis(env.REDIS_URL);
    await sub.subscribe(`events:${tid}`);
    sub.on("message", (_ch, msg) => rep.raw.write(`data: ${msg}\n\n`));
    const ping = setInterval(() => rep.raw.write(": ping\n\n"), 25_000);
    // the stream must not outlive its token: close it at expiry and the panel reconnects with a fresh one
    const expire = setTimeout(() => rep.raw.end(), Math.max(0, (auth.exp ?? 0) * 1000 - Date.now()));
    req.raw.on("close", () => { clearInterval(ping); clearTimeout(expire); sub.disconnect(); });
    rep.hijack();
  });
}
