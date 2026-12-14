import type { FastifyReply, FastifyRequest } from "fastify";
import { verifyAccess, type AccessClaims } from "./jwt.ts";
import type { Permission } from "./permissions.ts";
import { db } from "./db.ts";

declare module "fastify" {
  interface FastifyRequest {
    auth?: AccessClaims;
  }
}

export class HttpError extends Error {
  constructor(public statusCode: number, message: string, public code?: string) { super(message); }
}

export async function authenticate(req: FastifyRequest) {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) throw new HttpError(401, "Not authenticated");
  try {
    req.auth = await verifyAccess(h.slice(7));
  } catch {
    throw new HttpError(401, "Session expired", "token_expired");
  }
}

/** preHandler: authenticated AND holds every listed permission. */
export const can = (...perms: Permission[]) => async (req: FastifyRequest, _rep: FastifyReply) => {
  await authenticate(req);
  const missing = perms.filter((p) => !req.auth!.perms.includes(p));
  if (missing.length) throw new HttpError(403, `Missing permission: ${missing.join(", ")}`);
};

/** The tenant a request acts on. Superadmins pick one via the X-Tenant-Id header. */
export function tenantOf(req: FastifyRequest): string {
  const a = req.auth!;
  if (a.tid) return a.tid;
  const t = req.headers["x-tenant-id"];
  if (a.role === "SUPERADMIN" && typeof t === "string" && t) return t;
  throw new HttpError(400, "No tenant selected");
}

export async function audit(req: FastifyRequest, action: string, target?: string, meta?: object) {
  await db.auditLog.create({
    data: { tenantId: req.auth?.tid ?? null, userId: req.auth?.sub, action, target, meta: meta as object, ip: req.ip },
  }).catch(() => {});
}
