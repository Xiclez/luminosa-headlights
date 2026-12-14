/**
 * PayPal Orders v2 using each tenant's own REST app credentials (encrypted at rest).
 * The same JS SDK buttons also render Venmo for eligible US buyers (enable-funding=venmo).
 */
import { env } from "../config.ts";
import { decrypt } from "../lib/crypto.ts";
import { HttpError } from "../lib/auth.ts";

type Creds = { paypalClientId: string | null; paypalSecretEnc: string | null; paypalEnv: string };

const base = (t: Creds) => (t.paypalEnv === "live" ? env.PAYPAL_API_BASE_LIVE : env.PAYPAL_API_BASE_SANDBOX);

const tokenCache = new Map<string, { token: string; exp: number }>();
async function token(t: Creds) {
  if (!t.paypalClientId || !t.paypalSecretEnc) throw new HttpError(400, "PayPal is not connected for this business");
  const c = tokenCache.get(t.paypalClientId);
  if (c && c.exp > Date.now()) return c.token;
  const r = await fetch(`${base(t)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: "Basic " + Buffer.from(`${t.paypalClientId}:${decrypt(t.paypalSecretEnc)}`).toString("base64"),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new HttpError(400, "PayPal rejected the credentials");
  const d = (await r.json()) as { access_token: string; expires_in: number };
  tokenCache.set(t.paypalClientId, { token: d.access_token, exp: Date.now() + (d.expires_in - 60) * 1000 });
  return d.access_token;
}

async function pp<T = any>(t: Creds, method: string, path: string, body?: unknown, idem?: string): Promise<T> {
  const r = await fetch(`${base(t)}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await token(t)}`, "content-type": "application/json",
      ...(idem ? { "PayPal-Request-Id": idem } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(r.status >= 500 ? 502 : 400, `PayPal: ${data?.details?.[0]?.description ?? data?.message ?? r.statusText}`);
  return data as T;
}

export const verifyCredentials = (t: Creds) => token(t).then(() => true);

export async function createOrder(t: Creds, o: { bookingId: string; code: string; amountCents: number; description: string }) {
  return pp<{ id: string }>(t, "POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: o.code,
      custom_id: o.bookingId,
      description: o.description.slice(0, 127),
      amount: { currency_code: "USD", value: (o.amountCents / 100).toFixed(2) },
    }],
  }, `order-${o.bookingId}-${o.amountCents}`);
}

export async function captureOrder(t: Creds, orderId: string) {
  const d = await pp<any>(t, "POST", `/v2/checkout/orders/${orderId}/capture`, {}, `capture-${orderId}`);
  const cap = d.purchase_units?.[0]?.payments?.captures?.[0];
  const br = cap?.seller_receivable_breakdown;
  const cents = (v?: { value: string }) => Math.round(Number(v?.value ?? 0) * 100);
  return {
    status: d.status as string, // COMPLETED
    bookingId: d.purchase_units?.[0]?.custom_id ?? cap?.custom_id,
    captureId: cap?.id as string,
    amount: cents(br?.gross_amount ?? cap?.amount),
    fee: cents(br?.paypal_fee),
    net: cents(br?.net_amount),
    // PayPal reports the funding source on the order; Venmo payments come back as payment_source.venmo
    method: d.payment_source?.venmo ? "venmo" : "paypal",
    raw: d,
  };
}

/** Full refund of a capture. Returns the refunded amount in cents. */
export async function refundCapture(t: Creds, captureId: string) {
  const d = await pp<any>(t, "POST", `/v2/payments/captures/${captureId}/refund`, {}, `refund-${captureId}`);
  if (d.status !== "COMPLETED" && d.status !== "PENDING") throw new HttpError(502, `PayPal refund ${d.status}`);
  return Math.round(Number(d.amount?.value ?? 0) * 100);
}
