/** SMS channel through Twilio. Each business connects its own Twilio account (Account SID + Auth Token, stored encrypted)
 *  and picks one of its numbers; we point that number's incoming-SMS webhook at us so replies land in the inbox.
 *  US texting from a 10-digit number needs A2P 10DLC registration — that's done once in the Twilio console. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config.ts";
import { decrypt } from "../lib/crypto.ts";

type Creds = { twilioAccountSid: string | null; twilioAuthEnc: string | null };
type SmsTenant = Creds & { id: string; twilioFrom: string | null };

const API = "https://api.twilio.com/2010-04-01";

export const smsReady = (t: { twilioAccountSid: string | null; twilioAuthEnc: string | null; twilioFrom: string | null }) =>
  !!(t.twilioAccountSid && t.twilioAuthEnc && t.twilioFrom);

export const inboundUrl = (tenantId: string) => `${env.PUBLIC_URL}/api/webhooks/twilio/sms/${tenantId}`;
export const statusUrl = (tenantId: string) => `${env.PUBLIC_URL}/api/webhooks/twilio/status/${tenantId}`;

async function call<T>(sid: string, token: string, method: "GET" | "POST", path: string, form?: Record<string, string>): Promise<T> {
  const r = await fetch(`${API}/Accounts/${sid}${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(twilioError(d.code, d.message ?? r.statusText)), { code: d.code as number | undefined, status: r.status });
  return d as T;
}
const callAs = <T>(t: Creds, method: "GET" | "POST", path: string, form?: Record<string, string>) => {
  if (!t.twilioAccountSid || !t.twilioAuthEnc) throw new Error("Twilio no está conectado");
  return call<T>(t.twilioAccountSid, decrypt(t.twilioAuthEnc), method, path, form);
};

/** The errors an owner can act on, in their words. */
function twilioError(code: number | undefined, fallback: string) {
  switch (code) {
    case 20003: return "Twilio rechazó el Account SID o el Auth Token";
    case 21211: case 21614: return "Ese número no es un celular válido para mensajes de texto";
    case 21408: return "Tu cuenta de Twilio no tiene permiso para enviar SMS a ese país";
    case 21608: return "Cuenta de prueba de Twilio: solo puede enviar a números verificados (agrégalo en Twilio → Verified Caller IDs)";
    case 21610: return "El cliente respondió STOP y no acepta mensajes de texto";
    case 30034: return "El número aún no tiene el registro A2P 10DLC aprobado";
    default: return `Twilio: ${fallback}`;
  }
}

/** Checks the credentials against Twilio and returns what we show the owner. */
export async function verifyAccount(sid: string, token: string) {
  const a = await call<{ friendly_name: string; status: string; type: string }>(sid, token, "GET", ".json");
  if (a.status !== "active") throw new Error(`La cuenta de Twilio está ${a.status}`);
  return { name: a.friendly_name, trial: a.type === "Trial" };
}

/** The account's numbers that can send texts. Takes plain credentials so it works right after the owner pastes them. */
export async function listNumbers(sid: string, token: string) {
  const r = await call<{ incoming_phone_numbers: { sid: string; phone_number: string; friendly_name: string; capabilities: { sms: boolean } }[] }>(
    sid, token, "GET", "/IncomingPhoneNumbers.json?PageSize=100");
  return r.incoming_phone_numbers.filter((n) => n.capabilities.sms).map((n) => ({ sid: n.sid, number: n.phone_number, name: n.friendly_name }));
}

/** Point the number's incoming SMS at this tenant's webhook. */
export async function useNumber(t: Creds & { id: string }, numberSid: string) {
  const n = await callAs<{ phone_number: string }>(t, "POST", `/IncomingPhoneNumbers/${numberSid}.json`, { SmsUrl: inboundUrl(t.id), SmsMethod: "POST" });
  return n.phone_number;
}

export async function sendSms(t: SmsTenant, toE164: string, body: string): Promise<{ id: string }> {
  if (!smsReady(t)) throw new Error("SMS no está configurado (Ajustes → Conexiones → SMS)");
  const m = await callAs<{ sid: string }>(t, "POST", "/Messages.json", { To: toE164, From: t.twilioFrom!, Body: body, StatusCallback: statusUrl(t.id) });
  return { id: m.sid };
}

/** X-Twilio-Signature: base64 HMAC-SHA1 of the exact URL Twilio called + every POST param (sorted by name, key then value). */
export function validSignature(t: Creds, url: string, params: URLSearchParams, signature: string | undefined) {
  if (!signature || !t.twilioAuthEnc) return false;
  const data = url + [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + v).join("");
  const expected = createHmac("sha1", decrypt(t.twilioAuthEnc)).update(data, "utf8").digest();
  const got = Buffer.from(signature, "base64");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Twilio's MessageStatus → ours. */
export const STATUS: Record<string, string> = {
  queued: "queued", accepted: "queued", sending: "sent", sent: "sent", delivered: "delivered", read: "read", undelivered: "failed", failed: "failed",
};
