import { SignJWT, jwtVerify } from "jose";
import { env } from "../config.ts";

const KEY = new TextEncoder().encode(env.JWT_SECRET);
const ISS = "luminosa-api";

export type AccessClaims = { sub: string; tid: string | null; role: string; perms: string[]; exp?: number };

export async function signAccess(c: AccessClaims) {
  return new SignJWT({ tid: c.tid, role: c.role, perms: c.perms, typ: "access" })
    .setProtectedHeader({ alg: "HS256" }).setSubject(c.sub).setIssuer(ISS)
    .setIssuedAt().setExpirationTime(env.ACCESS_TOKEN_TTL).sign(KEY);
}

export async function verifyAccess(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, KEY, { issuer: ISS });
  if (payload.typ !== "access") throw new Error("wrong token type");
  return { sub: payload.sub!, tid: (payload.tid as string) ?? null, role: payload.role as string, perms: payload.perms as string[], exp: payload.exp };
}

/** Short-lived token proving the password step passed; only valid for the MFA step. */
export async function signMfaChallenge(userId: string) {
  return new SignJWT({ typ: "mfa" }).setProtectedHeader({ alg: "HS256" }).setSubject(userId)
    .setIssuer(ISS).setIssuedAt().setExpirationTime("5m").sign(KEY);
}

export async function verifyMfaChallenge(token: string) {
  const { payload } = await jwtVerify(token, KEY, { issuer: ISS });
  if (payload.typ !== "mfa") throw new Error("wrong token type");
  return payload.sub!;
}

/** Signed OAuth `state` (CSRF protection for Stripe Connect onboarding). */
export async function signState(data: Record<string, string>) {
  return new SignJWT({ ...data, typ: "state" }).setProtectedHeader({ alg: "HS256" }).setIssuer(ISS)
    .setExpirationTime("30m").sign(KEY);
}
export async function verifyState(token: string) {
  const { payload } = await jwtVerify(token, KEY, { issuer: ISS });
  if (payload.typ !== "state") throw new Error("wrong token type");
  return payload as Record<string, string>;
}

/** Link in the yearly reminder: opens the booking form pre-filled for this customer. */
export async function signRebook(customerId: string, tenantId: string) {
  return new SignJWT({ cid: customerId, tid: tenantId, typ: "rebook" }).setProtectedHeader({ alg: "HS256" }).setIssuer(ISS)
    .setExpirationTime("400d").sign(KEY);
}
export async function verifyRebook(token: string) {
  const { payload } = await jwtVerify(token, KEY, { issuer: ISS });
  if (payload.typ !== "rebook") throw new Error("wrong token type");
  return { customerId: payload.cid as string, tenantId: payload.tid as string };
}
