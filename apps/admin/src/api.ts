/** API client: short-lived access token in memory, refresh token in an httpOnly cookie. */
export type User = {
  id: string; email: string; name: string; role: string; mfaEnabled: boolean; mustChangePassword?: boolean; tenantId: string | null;
  tenant: { name: string; slug: string } | null; permissions: string[];
};

let accessToken: string | null = null;
let tokenExp = 0; // ms epoch
let refreshing: Promise<boolean> | null = null;
export const getToken = () => accessToken;
export const setToken = (t: string | null, idleMinutes?: number) => {
  accessToken = t;
  tokenExp = 0;
  if (idleMinutes) idleMs = idleMinutes * 60_000;
  try { if (t) tokenExp = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000; } catch {}
};
export const tokenExpiresIn = () => tokenExp - Date.now();

/* ---- inactivity: the session ends after `idleMs` without input. Activity is shared between tabs so an
   idle tab doesn't log out one that's in use. ---- */
let idleMs = 10 * 60_000;
let lastAct = Date.now();
const ACT_KEY = "lum_act";
export const idleLimit = () => idleMs;
export function idleFor() {
  let other = 0;
  try { other = Number(localStorage.getItem(ACT_KEY)) || 0; } catch {}
  return Date.now() - Math.max(lastAct, other);
}
export function markActive() {
  const now = Date.now();
  if (now - lastAct < 5000) return;
  lastAct = now;
  try { localStorage.setItem(ACT_KEY, String(now)); } catch {}
}
for (const ev of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) addEventListener(ev, markActive, { passive: true, capture: true });

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: any) { super(message); }
}

/** Rotates the session. Refuses once the user has been idle too long, so background work
 *  (live events, polling) can never keep an unattended panel signed in. */
export async function refresh(): Promise<boolean> {
  if (idleFor() >= idleMs) return false;
  refreshing ??= fetch("/api/auth/refresh", { method: "POST", credentials: "include" })
    .then(async (r) => {
      if (!r.ok) return false;
      const d = await r.json();
      setToken(d.accessToken, d.idleMinutes);
      onUser?.(d.user);
      return true;
    })
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

let onUser: ((u: User | null) => void) | null = null;
export const subscribeUser = (fn: (u: User | null) => void) => { onUser = fn; };

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; retry?: boolean } = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    credentials: "include",
    headers: {
      ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401 && opts.retry !== false && !path.startsWith("/auth/")) {
    if (await refresh()) return api(path, { ...opts, retry: false });
    accessToken = null;
    onUser?.(null);
  }
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, data?.error ?? r.statusText, data);
  return data as T;
}

export const tryRestoreSession = refresh;

/** Multipart upload with progress (fetch can't report upload progress). */
export function upload<T = any>(path: string, file: File, onProgress?: (pct: number) => void, retry = true): Promise<T> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", `/api${path}`);
    x.withCredentials = true;
    if (accessToken) x.setRequestHeader("authorization", `Bearer ${accessToken}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    x.onerror = () => reject(new ApiError(0, "Se perdió la conexión durante la subida"));
    x.onload = async () => {
      let data: any = null;
      try { data = JSON.parse(x.responseText); } catch {}
      if (x.status === 401 && retry && (await refresh())) return upload<T>(path, file, onProgress, false).then(resolve, reject);
      if (x.status >= 400) return reject(new ApiError(x.status, data?.error ?? x.statusText, data));
      resolve(data as T);
    };
    const fd = new FormData();
    fd.append("file", file);
    x.send(fd);
  });
}

export const CHANNEL_LABEL: Record<string, string> = { sms: "SMS", email: "Correo", whatsapp: "WhatsApp" };

export const money = (cents: number | null | undefined) =>
  ((cents ?? 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Pendiente de pago", CONFIRMED: "Confirmada", ON_THE_WAY: "En camino", IN_PROGRESS: "En proceso",
  COMPLETED: "Terminada", CANCELLED: "Cancelada", NO_SHOW: "No se presentó",
};

/** Live events from the API (SSE). Reconnects with a fresh token. */
export function subscribeEvents(handler: (e: { type: string; data: any }) => void) {
  let es: EventSource | null = null, closed = false, timer: number | undefined;
  const open = () => {
    if (closed || !accessToken) { timer = window.setTimeout(open, 3000); return; }
    es = new EventSource(`/api/admin/events?token=${encodeURIComponent(accessToken)}`);
    es.onmessage = (m) => { try { handler(JSON.parse(m.data)); } catch {} };
    es.onerror = () => { es?.close(); timer = window.setTimeout(async () => { await refresh(); open(); }, 4000); };
  };
  open();
  return () => { closed = true; es?.close(); clearTimeout(timer); };
}
