import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { hash, verify } from "@node-rs/argon2";
import { generateSecret, generateURI, verify as verifyTotp } from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { authenticate, audit, HttpError } from "../lib/auth.ts";
import { signAccess, signMfaChallenge, verifyMfaChallenge } from "../lib/jwt.ts";
import { decrypt, encrypt, randomToken, sha256 } from "../lib/crypto.ts";
import { effectivePermissions } from "../lib/permissions.ts";
import { env, isProd } from "../config.ts";

const COOKIE = "lum_rt";
// Sliding idle window: every refresh rotates the token and pushes the expiry SESSION_IDLE_MINUTES ahead.
// The panel only refreshes while the user is active, so 10 idle minutes end the session server-side too.
const IDLE_MS = env.SESSION_IDLE_MINUTES * 60_000;
const cookieOpts = {
  httpOnly: true, secure: isProd, sameSite: "strict" as const, path: "/api/auth",
  maxAge: IDLE_MS / 1000,
};
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const ROTATION_GRACE_MS = 30_000;

async function issueSession(req: FastifyRequest, rep: FastifyReply, userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { tenant: true } });
  const refresh = randomToken(48);
  await db.session.create({
    data: {
      userId, tokenHash: sha256(refresh), userAgent: req.headers["user-agent"]?.slice(0, 250), ip: req.ip,
      expiresAt: new Date(Date.now() + IDLE_MS),
    },
  });
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null } });
  rep.setCookie(COOKIE, refresh, cookieOpts);
  const perms = effectivePermissions(user);
  return {
    accessToken: await signAccess({ sub: user.id, tid: user.tenantId, role: user.role, perms }),
    idleMinutes: env.SESSION_IDLE_MINUTES,
    user: publicUser(user, perms),
  };
}

export const publicUser = (u: { id: string; email: string; name: string; role: string; mfaEnabled: boolean; mustChangePassword?: boolean; tenantId: string | null; tenant?: { name: string; slug: string } | null }, perms: string[]) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, mfaEnabled: u.mfaEnabled, mustChangePassword: !!u.mustChangePassword, tenantId: u.tenantId,
  tenant: u.tenant ? { name: u.tenant.name, slug: u.tenant.slug } : null, permissions: perms,
});

function checkTotp(secretEnc: string, code: string) {
  return verifyTotp({ secret: decrypt(secretEnc), token: code.replace(/\s/g, ""), epochTolerance: 30 }).then((r) => r.valid);
}

export default async function authRoutes(app: FastifyInstance) {
  const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

  app.post("/login", strict, async (req, rep) => {
    const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
    // same error for unknown email / bad password / disabled to avoid account enumeration
    const bad = new HttpError(401, "Invalid email or password");
    if (!user || !user.active) { await hash("timing-equalizer"); throw bad; }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(429, "Too many attempts. Try again later.");
    if (!(await verify(user.passwordHash, password))) {
      const fails = user.failedLogins + 1;
      await db.user.update({
        where: { id: user.id },
        data: { failedLogins: fails, lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 60_000) : null },
      });
      throw bad;
    }
    if (user.mfaEnabled) return { mfaRequired: true, mfaToken: await signMfaChallenge(user.id) };
    await audit(req, "auth.login", user.id);
    return issueSession(req, rep, user.id);
  });

  app.post("/mfa/verify", strict, async (req, rep) => {
    const { mfaToken, code } = z.object({ mfaToken: z.string(), code: z.string().min(6).max(20) }).parse(req.body);
    let userId: string;
    try { userId = await verifyMfaChallenge(mfaToken); } catch { throw new HttpError(401, "MFA session expired, sign in again"); }
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecretEnc) throw new HttpError(400, "MFA not configured");
    let ok = /^\d{6}$/.test(code.trim()) && (await checkTotp(user.mfaSecretEnc, code));
    if (!ok) {
      // recovery code fallback (single use)
      for (const [i, h] of user.recoveryCodes.entries()) {
        if (await verify(h, code.trim().toUpperCase())) {
          ok = true;
          await db.user.update({ where: { id: user.id }, data: { recoveryCodes: user.recoveryCodes.filter((_, j) => j !== i) } });
          await audit(req, "auth.recovery_code_used", user.id);
          break;
        }
      }
    }
    if (!ok) throw new HttpError(401, "Invalid code");
    await audit(req, "auth.login", user.id, { mfa: true });
    return issueSession(req, rep, user.id);
  });

  app.post("/refresh", async (req, rep) => {
    const token = req.cookies[COOKIE];
    if (!token) throw new HttpError(401, "No session");
    const s = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    // Two refreshes racing with the same cookie (page reload while the SSE reconnects, two tabs)
    // is normal: a token rotated in the last few seconds is still honored.
    const racing = s?.revokedAt && Date.now() - s.revokedAt.getTime() < ROTATION_GRACE_MS;
    if (!s || (s.revokedAt && !racing) || s.expiresAt < new Date() || !s.user.active) {
      // an old revoked token being replayed is a theft signal: kill every session of that user
      if (s?.revokedAt) await db.session.updateMany({ where: { userId: s.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      rep.clearCookie(COOKIE, { path: cookieOpts.path });
      throw new HttpError(401, "Session expired");
    }
    if (!s.revokedAt) await db.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } }); // rotation
    return issueSession(req, rep, s.userId);
  });

  app.post("/logout", async (req, rep) => {
    const token = req.cookies[COOKIE];
    if (token) await db.session.updateMany({ where: { tokenHash: sha256(token) }, data: { revokedAt: new Date() } });
    rep.clearCookie(COOKIE, { path: cookieOpts.path });
    return { ok: true };
  });

  app.get("/me", { preHandler: authenticate }, async (req) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.auth!.sub }, include: { tenant: true } });
    return publicUser(u, effectivePermissions(u));
  });

  app.post("/password", { preHandler: authenticate, ...strict }, async (req) => {
    const { current, next } = z.object({ current: z.string(), next: z.string().min(10) }).parse(req.body);
    const u = await db.user.findUniqueOrThrow({ where: { id: req.auth!.sub } });
    if (!(await verify(u.passwordHash, current))) throw new HttpError(400, "Current password is wrong");
    if (next === current) throw new HttpError(400, "La nueva contraseña debe ser distinta");
    await db.user.update({ where: { id: u.id }, data: { passwordHash: await hash(next), mustChangePassword: false } });
    await audit(req, "auth.password_changed", u.id);
    return { ok: true };
  });

  // ---- MFA enrollment (Google Authenticator / Microsoft Authenticator / Authy / 1Password: any TOTP app) ----

  app.post("/mfa/setup", { preHandler: authenticate }, async (req) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.auth!.sub }, include: { tenant: true } });
    if (u.mfaEnabled) throw new HttpError(400, "MFA already enabled");
    const secret = generateSecret();
    await db.user.update({ where: { id: u.id }, data: { mfaSecretEnc: encrypt(secret) } });
    const uri = generateURI({ issuer: u.tenant?.name ?? "Luminosa Admin", label: u.email, secret });
    return { secret, otpauthUrl: uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
  });

  app.post("/mfa/enable", { preHandler: authenticate }, async (req) => {
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const u = await db.user.findUniqueOrThrow({ where: { id: req.auth!.sub } });
    if (!u.mfaSecretEnc || !(await checkTotp(u.mfaSecretEnc, code))) throw new HttpError(400, "Invalid code");
    const codes = Array.from({ length: 8 }, () => randomToken(6).replace(/[-_]/g, "X").slice(0, 8).toUpperCase());
    await db.user.update({
      where: { id: u.id },
      data: { mfaEnabled: true, recoveryCodes: await Promise.all(codes.map((c) => hash(c))) },
    });
    await audit(req, "auth.mfa_enabled", u.id);
    return { recoveryCodes: codes };
  });

  app.post("/mfa/disable", { preHandler: authenticate }, async (req) => {
    const { password, code } = z.object({ password: z.string(), code: z.string() }).parse(req.body);
    const u = await db.user.findUniqueOrThrow({ where: { id: req.auth!.sub } });
    if (!(await verify(u.passwordHash, password)) || !u.mfaSecretEnc || !(await checkTotp(u.mfaSecretEnc, code)))
      throw new HttpError(400, "Invalid password or code");
    await db.user.update({ where: { id: u.id }, data: { mfaEnabled: false, mfaSecretEnc: null, recoveryCodes: [] } });
    await audit(req, "auth.mfa_disabled", u.id);
    return { ok: true };
  });

  app.get("/sessions", { preHandler: authenticate }, async (req) =>
    db.session.findMany({
      where: { userId: req.auth!.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ip: true, createdAt: true }, orderBy: { createdAt: "desc" },
    }));
}
