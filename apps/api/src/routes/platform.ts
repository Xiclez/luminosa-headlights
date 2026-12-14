import type { FastifyInstance, FastifyRequest } from "fastify";
import { hash } from "@node-rs/argon2";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { audit, authenticate, HttpError } from "../lib/auth.ts";
import { DEFAULT_SETTINGS } from "../services/bookings.ts";

async function superadmin(req: FastifyRequest) {
  await authenticate(req);
  if (req.auth!.role !== "SUPERADMIN") throw new HttpError(403, "Platform operators only");
}

/** Platform operator: create and list businesses (tenants) with their first owner. */
export default async function platformRoutes(app: FastifyInstance) {
  app.get("/tenants", { preHandler: superadmin }, async () =>
    db.tenant.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, slug: true, name: true, domains: true, stripeStatus: true, whatsappState: true, platformFeeBps: true, _count: { select: { bookings: true, users: true } } },
    }));

  app.post("/tenants", { preHandler: superadmin }, async (req) => {
    const b = z.object({
      slug: z.string().regex(/^[a-z0-9-]{3,40}$/), name: z.string().min(2), domains: z.array(z.string().toLowerCase()).default([]),
      timezone: z.string().default("America/Chicago"), platformFeeBps: z.number().int().min(0).max(2000).default(0),
      owner: z.object({ email: z.string().email().toLowerCase(), name: z.string(), password: z.string().min(10).optional() }),
    }).parse(req.body);
    if (await db.user.findUnique({ where: { email: b.owner.email } })) throw new HttpError(409, "Owner email already in use");
    const temp = b.owner.password ?? `Faro-${randomBytes(6).toString("base64url")}`;
    const t = await db.tenant.create({
      data: {
        slug: b.slug, name: b.name, domains: b.domains, timezone: b.timezone, platformFeeBps: b.platformFeeBps, settings: DEFAULT_SETTINGS,
        users: { create: { email: b.owner.email, name: b.owner.name, role: "OWNER", passwordHash: await hash(temp), mustChangePassword: true } },
      },
    });
    await audit(req, "tenant.create", t.id);
    return { ...t, ownerTempPassword: temp };
  });
}
