/** Thin client for Evolution API v2 (self-hosted WhatsApp gateway, Baileys engine). */
import { env } from "../config.ts";
import { HttpError } from "../lib/auth.ts";

async function evo<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  if (!env.EVOLUTION_API_KEY) throw new HttpError(503, "Evolution API is not configured (EVOLUTION_API_KEY)");
  const r = await fetch(`${env.EVOLUTION_URL}${path}`, {
    method,
    headers: { apikey: env.EVOLUTION_API_KEY, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : {};
  if (!r.ok) throw new HttpError(r.status >= 500 ? 502 : r.status, `Evolution: ${data?.response?.message ?? data?.message ?? r.statusText}`);
  return data as T;
}

export const WEBHOOK_EVENTS = ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "CONNECTION_UPDATE", "QRCODE_UPDATED"];
const webhookUrl = () => `${env.API_INTERNAL_URL}/api/webhooks/evolution/${env.EVOLUTION_WEBHOOK_SECRET}`;

export async function createInstance(name: string) {
  return evo("POST", "/instance/create", {
    instanceName: name,
    integration: "WHATSAPP-BAILEYS",
    qrcode: true,
    groupsIgnore: true,
    alwaysOnline: false,
    readMessages: false,
    webhook: { url: webhookUrl(), byEvents: false, base64: false, events: WEBHOOK_EVENTS },
  });
}

/** Returns { base64 (data-url QR), pairingCode, code } while disconnected. */
export async function connect(name: string, phoneNumber?: string) {
  const q = phoneNumber ? `?number=${encodeURIComponent(phoneNumber)}` : "";
  return evo<{ base64?: string; pairingCode?: string; code?: string; instance?: { state: string } }>("GET", `/instance/connect/${name}${q}`);
}

export async function connectionState(name: string) {
  const r = await evo<{ instance: { state: string } }>("GET", `/instance/connectionState/${name}`);
  return r.instance?.state ?? "close"; // open | connecting | close
}

export async function fetchOwner(name: string): Promise<string | null> {
  const list = await evo<any[]>("GET", `/instance/fetchInstances?instanceName=${name}`);
  const owner = list?.[0]?.ownerJid ?? list?.[0]?.instance?.owner;
  return owner ? "+" + String(owner).split("@")[0].split(":")[0] : null;
}

export const logout = (name: string) => evo("DELETE", `/instance/logout/${name}`);
export const deleteInstance = (name: string) => evo("DELETE", `/instance/delete/${name}`);

export async function sendText(instance: string, numberDigits: string, text: string) {
  return evo<{ key: { id: string; remoteJid: string } }>("POST", `/message/sendText/${instance}`, { number: numberDigits, text });
}

/** Pull plain text out of the many WhatsApp message shapes. */
export function extractText(m: any): { kind: string; body: string } {
  if (!m) return { kind: "text", body: "" };
  if (m.conversation) return { kind: "text", body: m.conversation };
  if (m.extendedTextMessage?.text) return { kind: "text", body: m.extendedTextMessage.text };
  if (m.imageMessage) return { kind: "image", body: m.imageMessage.caption || "📷 Photo" };
  if (m.videoMessage) return { kind: "video", body: m.videoMessage.caption || "🎥 Video" };
  if (m.audioMessage) return { kind: "audio", body: "🎤 Voice note" };
  if (m.documentMessage) return { kind: "document", body: `📄 ${m.documentMessage.fileName ?? "Document"}` };
  if (m.locationMessage) return { kind: "text", body: `📍 https://maps.google.com/?q=${m.locationMessage.degreesLatitude},${m.locationMessage.degreesLongitude}` };
  if (m.stickerMessage) return { kind: "image", body: "Sticker" };
  return { kind: "text", body: "[unsupported message]" };
}
