/** Gmail API (OAuth 2.0, scope gmail.send): the business connects its own Gmail and emails go out from it. */
import { env } from "../config.ts";
import { db } from "../lib/db.ts";
import { decrypt, encrypt } from "../lib/crypto.ts";

const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "openid", "email"];
export const gmailConfigured = () => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const gmailRedirectUri = () => `${env.PUBLIC_URL}/api/admin/integrations/gmail/callback`;

export function authUrl(state: string) {
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: gmailRedirectUri(), response_type: "code",
    scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function token(body: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...body }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error_description ?? d.error ?? "Google token error"), { code: d.error });
  return d as { access_token: string; expires_in: number; refresh_token?: string; scope: string };
}

/** OAuth callback: trade the code for tokens and store the refresh token (encrypted) on the tenant. */
export async function connect(tenantId: string, code: string) {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: gmailRedirectUri() });
  if (!t.scope.includes("gmail.send")) throw new Error("Falta el permiso para enviar correos");
  if (!t.refresh_token) throw new Error("Google no devolvió un refresh token; vuelve a conectar");
  const me = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${t.access_token}` } }).then((r) => r.json());
  await db.tenant.update({ where: { id: tenantId }, data: { gmailAddress: me.email, gmailRefreshEnc: encrypt(t.refresh_token), gmailState: "connected" } });
  cache.set(tenantId, { token: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 });
  return me.email as string;
}

export async function disconnect(tenantId: string) {
  const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  if (t.gmailRefreshEnc) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(t.gmailRefreshEnc))}`, { method: "POST" }).catch(() => {});
  }
  cache.delete(tenantId);
  await db.tenant.update({ where: { id: tenantId }, data: { gmailAddress: null, gmailRefreshEnc: null, gmailState: "disconnected" } });
}

const cache = new Map<string, { token: string; exp: number }>();

async function accessToken(t: { id: string; gmailRefreshEnc: string | null }) {
  const hit = cache.get(t.id);
  if (hit && hit.exp > Date.now()) return hit.token;
  if (!t.gmailRefreshEnc) throw new Error("Gmail no está conectado");
  try {
    const r = await token({ refresh_token: decrypt(t.gmailRefreshEnc), grant_type: "refresh_token" });
    cache.set(t.id, { token: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 });
    return r.access_token;
  } catch (e) {
    // revoked, password changed, or (unverified app) the 7-day testing expiry: the owner has to reconnect
    if ((e as { code?: string }).code === "invalid_grant") await db.tenant.update({ where: { id: t.id }, data: { gmailState: "expired" } });
    throw e;
  }
}

export const gmailReady = (t: { gmailState: string; gmailRefreshEnc: string | null }) => t.gmailState === "connected" && !!t.gmailRefreshEnc;

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const linkify = (s: string) => s.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`);

/** Plain-text message bodies (the same templates as SMS/WhatsApp) sent as a simple text + HTML email. */
export async function sendEmail(t: { id: string; name: string; gmailAddress: string | null; gmailRefreshEnc: string | null }, to: string, subject: string, text: string) {
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">${linkify(esc(text)).replace(/\n/g, "<br>")}</div>`;
  const boundary = `lum_${Date.now().toString(36)}`;
  const mime = [
    `From: ${encodeHeader(t.name)} <${t.gmailAddress}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(text),
    `--${boundary}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(html),
    `--${boundary}--`,
  ].join("\r\n");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken(t)}`, "content-type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(mime, "utf8").toString("base64url") }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gmail: ${d.error?.message ?? r.statusText}`);
  return d as { id: string };
}
