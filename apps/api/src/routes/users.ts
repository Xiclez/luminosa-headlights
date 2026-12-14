import type { FastifyInstance } from "fastify";
import { hash } from "@node-rs/argon2";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, type Role } from "../lib/db.ts";
import { audit, can, HttpError, tenantOf } from "../lib/auth.ts";
import { canAssignRole, effectivePermissions, PERMISSIONS, ROLE_DEFAULTS } from "../lib/permissions.ts";

const ROLES = ["OWNER", "ADMIN", "MANAGER", "AGENT", "TECHNICIAN"] as const;
const select = { id: true, email: true, name: true, role: true, permissions: true, revoked: true, active: true, mfaEnabled: true, mustChangePassword: true, lastLoginAt: true, createdAt: true };
/** Readable temporary password, e.g. "Faro-7K3Q-9XMD". Shown once; the user must change it at first login. */
const tempPassword = () => {
  const a = "23456789ABCDEFGHJKMNPQRSTUVWXYZ", b = randomBytes(8);
  return `Faro-${[...b.subarray(0, 4)].map((x) => a[x % a.length]).join("")}-${[...b.subarray(4)].map((x) => a[x % a.length]).join("")}`;
};

export default async function userRoutes(app: FastifyInstance) {
  app.get("/users/meta", { preHandler: can("users.manage") }, async () => ({ roles: ROLES, permissions: PERMISSIONS, roleDefaults: ROLE_DEFAULTS }));

  app.get("/users", { preHandler: can("users.manage") }, async (req) => {
    const users = await db.user.findMany({ where: { tenantId: tenantOf(req) }, select, orderBy: { createdAt: "asc" } });
    return users.map((u) => ({ ...u, effective: effectivePermissions(u) }));
  });

  // Assignees for bookings / chat are visible to anyone who can work bookings
  app.get("/users/team", { preHandler: can("bookings.read") }, async (req) =>
    db.user.findMany({ where: { tenantId: tenantOf(req), active: true }, select: { id: true, name: true, role: true } }));

  const UserBody = z.object({
    email: z.string().email().toLowerCase(),
    name: z.string().min(1).max(100),
    role: z.enum(ROLES),
    password: z.string().min(10).max(200).optional(),
    permissions: z.array(z.enum(PERMISSIONS)).default([]),
    revoked: z.array(z.enum(PERMISSIONS)).default([]),
  });

  app.post("/users", { preHandler: can("users.manage") }, async (req) => {
    const b = UserBody.parse(req.body);
    if (!canAssignRole(req.auth!.role as Role, b.role)) throw new HttpError(403, `You cannot create ${b.role} users`);
    if (await db.user.findUnique({ where: { email: b.email } })) throw new HttpError(409, "Email already in use");
    const { password, ...rest } = b;
    const temp = password ?? tempPassword();
    const u = await db.user.create({ data: { ...rest, tenantId: tenantOf(req), passwordHash: await hash(temp), mustChangePassword: true }, select });
    await audit(req, "user.create", u.id, { role: u.role });
    return { ...u, tempPassword: temp };
  });

  app.patch("/users/:id", { preHandler: can("users.manage") }, async (req) => {
    const b = UserBody.partial().extend({ active: z.boolean().optional(), resetMfa: z.boolean().optional(), resetPassword: z.boolean().optional() }).parse(req.body);
    const target = await db.user.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) } });
    if (!target) throw new HttpError(404, "Not found");
    const me = req.auth!;
    if (target.id === me.sub && (b.role || b.active === false)) throw new HttpError(400, "You can't change your own role or disable yourself");
    if (!canAssignRole(me.role as Role, target.role)) throw new HttpError(403, "You can't edit a user at or above your role");
    if (b.role && !canAssignRole(me.role as Role, b.role)) throw new HttpError(403, `You cannot assign ${b.role}`);
    const { password: given, resetMfa, resetPassword, ...rest } = b;
    const password = resetPassword ? tempPassword() : given;
    const u = await db.user.update({
      where: { id: target.id },
      data: {
        ...rest,
        ...(password ? { passwordHash: await hash(password), mustChangePassword: true } : {}),
        ...(resetMfa ? { mfaEnabled: false, mfaSecretEnc: null, recoveryCodes: [] } : {}),
      },
      select,
    });
    // permission/role/password changes take effect immediately: force re-login
    if (b.role || b.permissions || b.revoked || password || b.active === false || resetMfa)
      await db.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req, "user.update", u.id, { ...rest, passwordChanged: !!password, resetMfa });
    return { ...u, ...(resetPassword ? { tempPassword: password } : {}) };
  });
}
