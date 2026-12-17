import { useEffect, useState } from "react";
import { NavLink, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { Err, PageHead, useAction, useApi, useLive } from "../components/ui";
import { BlockList } from "../components/Availability";
import { ScheduleGrid } from "../components/ScheduleGrid";
import { BOOKING_FIELDS, preview } from "../components/Placeholders";
import { VarEditor } from "../components/VarEditor";

const TABS = [
  { key: "business", label: "Negocio", perm: "settings.manage" },
  { key: "messages", label: "Mensajes", perm: "settings.manage" },
  { key: "connections", label: "Conexiones", perm: "integrations.manage" },
  { key: "account", label: "Mi cuenta", perm: null },
];
// old links (bookmarks, Stripe return URL) keep working
const ALIASES: Record<string, string> = { availability: "business", services: "business", whatsapp: "connections", payments: "connections", email: "connections", security: "account" };

export default function Settings() {
  const { can } = useAuth();
  const tabs = TABS.filter((t) => !t.perm || can(t.perm));
  const { tab: raw = tabs[0].key } = useParams();
  const tab = ALIASES[raw] ?? raw;
  return (
    <>
      <PageHead title="Ajustes" />
      <div className="tabs">{tabs.map((t) => <NavLink key={t.key} to={`/settings/${t.key}`} className={tab === t.key ? "on" : ""}>{t.label}</NavLink>)}</div>
      {tab === "business" && (
        <>
          <Business />
          <h2 className="section-title">Servicios y precios</h2>
          <Services />
          <h2 className="section-title">Horario y días libres</h2>
          <ScheduleGrid />
          <BlockList />
        </>
      )}
      {tab === "messages" && <Templates />}
      {tab === "connections" && <><Email /><Sms /><WhatsApp /><Payments /></>}
      {tab === "account" && <Security />}
    </>
  );
}

// ---------------- business ----------------

function Business() {
  const { data, error } = useApi<any>("/admin/settings");
  const [f, setF] = useState<any>(null);
  const { busy, err, run } = useAction();
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (data) setF({ ...data, cities: data.settings.cities.join(", "), domains: data.domains.join(", ") }); }, [data]);
  if (!f) return <Err msg={error} />;
  const s = f.settings;
  const set = (k: string, v: unknown) => setF({ ...f, settings: { ...s, [k]: v } });
  const save = () => run(async () => {
    await api("/admin/settings", {
      method: "PATCH",
      body: {
        name: f.name, phone: f.phone, email: f.email, timezone: f.timezone,
        domains: f.domains.split(",").map((x: string) => x.trim()).filter(Boolean),
        settings: { ...s, cities: f.cities.split(",").map((x: string) => x.trim()).filter(Boolean) },
      },
    });
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  });
  return (
    <section className="card form two">
      <label>Nombre del negocio<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>Teléfono público<input value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
      <label>Depósito para apartar una cita (USD)<input type="number" min={0} value={s.depositCents / 100} onChange={(e) => set("depositCents", Math.round(Number(e.target.value) * 100))} /></label>
      <label>Correo<input value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label className="span2">Ciudades donde das servicio<input value={f.cities} onChange={(e) => setF({ ...f, cities: e.target.value })} /></label>
      <label className="span2">Link de tus reseñas de Google<input value={s.reviewUrl ?? ""} onChange={(e) => set("reviewUrl", e.target.value)} placeholder="https://g.page/r/..." />
        <small className="muted">Se envía a los clientes que califican el servicio con 4 o 5 ⭐</small></label>
      <details className="span2 advanced">
        <summary className="muted small">Avanzado</summary>
        <div className="form two" style={{ marginTop: 12 }}>
          <label>Zona horaria<select value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>
            {["America/Chicago", "America/Denver", "America/Los_Angeles", "America/New_York", "America/Phoenix"].map((z) => <option key={z}>{z}</option>)}
          </select></label>
          <label>Minutos para pagar el depósito<input type="number" min={5} value={s.holdMinutes} onChange={(e) => set("holdMinutes", Number(e.target.value))} /></label>
          <label>Días a futuro para agendar<input type="number" min={1} value={s.bookingWindowDays} onChange={(e) => set("bookingWindowDays", Number(e.target.value))} /></label>
          <label>Prefijo del código de cita<input value={s.codePrefix} onChange={(e) => set("codePrefix", e.target.value.toUpperCase())} /></label>
          <label className="span2">Dominios del sitio público <small className="muted">— cambia esto solo si ya apuntaste el dominio a este servidor</small>
            <input value={f.domains} onChange={(e) => setF({ ...f, domains: e.target.value })} placeholder="luminosaheadlights.com, www.luminosaheadlights.com" /></label>
        </div>
      </details>
      <Err msg={err} />
      <div className="span2 row end">{saved && <span className="pos">Guardado ✓</span>}<button className="primary" disabled={busy} onClick={save}>Guardar</button></div>
    </section>
  );
}

// ---------------- services ----------------

function Services() {
  const { data, reload } = useApi<any[]>("/admin/services");
  const { busy, err, run } = useAction();
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { if (data) setRows(data); }, [data]);
  const upd = (i: number, k: string, v: unknown) => setRows(rows.map((r, j) => j === i ? { ...r, [k]: v, dirty: true } : r));
  const save = () => run(async () => {
    for (const r of rows.filter((x) => x.dirty)) {
      const { nameEn, nameEs, priceCents, durationMin, isAddon, active, sort } = r;
      await api(`/admin/services/${r.key}`, { method: "PUT", body: { nameEn, nameEs, priceCents, durationMin, isAddon, active, sort } });
    }
    reload();
  });
  return (
    <section className="card flush">
      <table className="tbl">
        <thead><tr><th>Clave</th><th>Nombre (EN)</th><th>Nombre (ES)</th><th>Precio</th><th>Min</th><th>Extra</th><th>Activo</th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.key}>
            <td><code>{r.key}</code></td>
            <td><input value={r.nameEn} onChange={(e) => upd(i, "nameEn", e.target.value)} /></td>
            <td><input value={r.nameEs} onChange={(e) => upd(i, "nameEs", e.target.value)} /></td>
            <td><input type="number" className="num" value={r.priceCents / 100} onChange={(e) => upd(i, "priceCents", Math.round(Number(e.target.value) * 100))} /></td>
            <td><input type="number" className="num" value={r.durationMin} onChange={(e) => upd(i, "durationMin", Number(e.target.value))} /></td>
            <td><input type="checkbox" checked={r.isAddon} onChange={(e) => upd(i, "isAddon", e.target.checked)} /></td>
            <td><input type="checkbox" checked={r.active} onChange={(e) => upd(i, "active", e.target.checked)} /></td>
          </tr>
        ))}</tbody>
      </table>
      <div className="pad row end"><Err msg={err} /><button className="primary" disabled={busy || !rows.some((r) => r.dirty)} onClick={save}>Guardar precios</button></div>
    </section>
  );
}

// ---------------- templates ----------------

const TPL: Record<string, { label: string; when: string }> = {
  booking_confirmed: { label: "Confirmación de cita", when: "al recibir el depósito" },
  booking_payment_link: { label: "Link de depósito", when: "cuando agendas desde el panel con “Enviar link de depósito”" },
  booking_rescheduled: { label: "Cita reprogramada", when: "al cambiar la fecha u hora" },
  reminder_24h: { label: "Recordatorio", when: "24 h antes de la cita" },
  on_the_way: { label: "En camino", when: "al marcar “Salir hacia allá”" },
  completed_invoice: { label: "Factura / recibo", when: "al terminar el servicio" },
  review_request: { label: "¿Cómo te fue? (1 a 5)", when: "2 h después de terminar" },
  review_thanks_good: { label: "Gracias + link de reseña", when: "si califica con 4 o 5" },
  review_thanks_bad: { label: "Gracias + te contactamos", when: "si califica con 1, 2 o 3 (y te avisamos a ti)" },
  booking_cancelled: { label: "Cancelación", when: "al cancelar la cita" },
  recall_12m: { label: "Seguimiento al año", when: "12 meses después, solo a quien aceptó promociones" },
};
function Templates() {
  const { data, reload } = useApi<any[]>("/admin/templates");
  return (
    <>
      <p className="muted small help">
        Estos mensajes se envían solos en cada paso de la cita, por el medio que eligió cada cliente (mensaje de texto o correo). Escribe el texto y <b>arrastra las tarjetas</b> (Nombre, Fecha, Dirección…)
        al lugar del mensaje donde quieras que aparezca ese dato: se rellena automáticamente para cada cliente. Cada cliente lo recibe en su idioma.
      </p>
      {data?.map((t) => <TemplateCard key={t.key} t={t} onSaved={reload} />)}
    </>
  );
}

function TemplateCard({ t, onSaved }: { t: any; onSaved: () => void }) {
  const initial = { es: t.bodyEs as string, en: t.bodyEn as string, enabled: t.enabled as boolean };
  const [f, setF] = useState(initial);
  const [lang, setLang] = useState<"es" | "en">("es");
  const { busy, err, run } = useAction();
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const save = () => run(async () => {
    await api(`/admin/templates/${t.key}`, { method: "PUT", body: { bodyEs: f.es, bodyEn: f.en, enabled: f.enabled } });
    onSaved();
  });
  return (
    <section className={`card tpl${f.enabled ? "" : " dim"}`}>
      <div className="row between">
        <div><b>{TPL[t.key]?.label}</b> <small className="muted">· se envía {TPL[t.key]?.when.toLowerCase()}</small></div>
        <label className="check"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Enviar este mensaje</label>
      </div>
      <div className="seg small" style={{ margin: "10px 0" }}>
        <button className={lang === "es" ? "on" : ""} onClick={() => setLang("es")}>Clientes en español</button>
        <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>Clientes en inglés</button>
      </div>
      <div className="tpl-edit">
        <VarEditor key={lang} value={f[lang]} fields={BOOKING_FIELDS} rows={7} onChange={(v) => setF((cur) => ({ ...cur, [lang]: v }))} />
        <div>
          <span className="lbl">Así lo verá el cliente (ejemplo)</span>
          <div className="wa-bubble">{preview(f[lang], BOOKING_FIELDS, lang) || <span className="muted">Mensaje vacío</span>}</div>
        </div>
      </div>
      <Err msg={err} />
      {dirty && (
        <div className="row end">
          <button className="ghost sm" onClick={() => setF(initial)}>Descartar</button>
          <button className="primary sm" disabled={busy} onClick={save}>Guardar</button>
        </div>
      )}
    </section>
  );
}

// ---------------- Email (Gmail) ----------------

const GMAIL_BACK: Record<string, [string, string]> = {
  done: ["pos", "Gmail conectado ✓"],
  cancelled: ["err", "Se canceló la conexión con Google."],
  error: ["err", "Google no completó la conexión. Inténtalo de nuevo y acepta el permiso de enviar correos."],
  expired: ["err", "El enlace expiró. Inténtalo de nuevo."],
};
function Email() {
  const { data, reload } = useApi<any>("/admin/integrations");
  const [sp] = useSearchParams();
  const [ok, setOk] = useState<string | null>(null);
  const { busy, err, run } = useAction();
  if (!data) return null;
  const g = data.gmail, back = GMAIL_BACK[sp.get("gmail") ?? ""];
  const connect = () => run(async () => { const r = await api("/admin/integrations/gmail/connect", { method: "POST" }); location.href = r.url; });
  return (
    <section className="card">
      <h3>Correo (Gmail)</h3>
      <p className="muted small">Las confirmaciones, recordatorios y recibos les llegan desde el Gmail del negocio a los clientes que eligen recibirlos por correo. Google solo te pide permiso para <b>enviar</b> correos: no se lee tu bandeja. Si el cliente responde, la respuesta te llega a tu Gmail de siempre.</p>
      {back && <p className={back[0]}>{back[1]}</p>}
      {!g.configured && <p className="err">La plataforma aún no tiene GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET configurados.</p>}
      {g.state === "connected" ? (
        <div className="connected">
          <span className="pos big">● Conectado</span> <b>{g.address}</b>
          <button className="ghost sm" disabled={busy} onClick={() => run(async () => { const r = await api("/admin/integrations/gmail/test", { method: "POST" }); setOk(`Correo de prueba enviado a ${r.to}`); })}>Enviar correo de prueba</button>
          <button className="ghost danger sm" disabled={busy} onClick={() => confirm("¿Desconectar Gmail? Los clientes que eligieron correo dejarán de recibir avisos.") && run(async () => { await api("/admin/integrations/gmail", { method: "DELETE" }); reload(); })}>Desconectar</button>
        </div>
      ) : (
        <>
          {g.state === "expired" && <p className="err">Google cerró la conexión con {g.address ?? "tu Gmail"}. Vuelve a conectar para seguir enviando correos.</p>}
          <button className="primary" disabled={busy || !g.configured} onClick={connect}>{g.state === "expired" ? "Volver a conectar Gmail" : "Conectar Gmail"}</button>
        </>
      )}
      {ok && <p className="pos small">{ok}</p>}
      <Err msg={err} />
    </section>
  );
}

// ---------------- SMS ----------------

function Sms() {
  const { data, reload } = useApi<any>("/admin/integrations");
  const [creds, setCreds] = useState({ accountSid: "", authToken: "" });
  const [numbers, setNumbers] = useState<{ sid: string; number: string; name: string }[] | null>(null);
  const [trial, setTrial] = useState(false);
  const [to, setTo] = useState("");
  const [ok, setOk] = useState<string | null>(null);
  const { busy, err, run } = useAction();
  const s = data?.sms;
  // connected but no number chosen yet (e.g. page reloaded mid-setup): fetch the list
  useEffect(() => { if (s?.connected && !s.from && !numbers) run(async () => setNumbers(await api("/admin/integrations/sms/numbers"))); }, [s?.connected, s?.from]);
  if (!data) return null;

  const pick = (sid: string) => run(async () => { await api("/admin/integrations/sms/number", { method: "PUT", body: { sid } }); setNumbers(null); reload(); });
  return (
    <section className="card">
      <h3>Mensajes de texto (SMS · Twilio)</h3>
      <p className="muted small">
        Las confirmaciones, recordatorios y recibos les llegan por mensaje de texto a los clientes que lo eligen, y sus respuestas aparecen en Conversaciones.
        Necesitas una cuenta en <a href="https://console.twilio.com" target="_blank" rel="noreferrer">twilio.com</a> con un número de EE.UU. y el registro <b>A2P 10DLC</b> aprobado (sin él, los operadores bloquean los textos).
      </p>
      {s.ready ? (
        <>
          <div className="connected">
            <span className="pos big">● Activo</span> <b>{s.from}</b>
            <button className="ghost sm" disabled={busy} onClick={() => run(async () => setNumbers(await api("/admin/integrations/sms/numbers")))}>Cambiar número</button>
            <button className="ghost danger sm" disabled={busy} onClick={() => confirm("¿Desconectar Twilio? Los clientes que eligieron SMS recibirán sus avisos por correo.") && run(async () => { await api("/admin/integrations/sms", { method: "DELETE" }); setNumbers(null); reload(); })}>Desconectar</button>
          </div>
          <div className="row">
            <input placeholder="Tu celular, ej. 432 555 0123" value={to} onChange={(e) => setTo(e.target.value)} />
            <button className="ghost sm" disabled={busy || !to} onClick={() => run(async () => { const r = await api("/admin/integrations/sms/test", { body: { to } }); setOk(`SMS de prueba enviado a ${r.to}`); })}>Enviar SMS de prueba</button>
          </div>
        </>
      ) : !s.connected ? (
        <div className="stack">
          <p className="small">En Twilio → <b>Account Info</b> copia el <b>Account SID</b> y el <b>Auth Token</b>. El token se guarda cifrado.</p>
          <input placeholder="Account SID (AC…)" value={creds.accountSid} onChange={(e) => setCreds({ ...creds, accountSid: e.target.value })} />
          <input placeholder="Auth Token" type="password" autoComplete="off" value={creds.authToken} onChange={(e) => setCreds({ ...creds, authToken: e.target.value })} />
          <div className="row end"><button className="primary" disabled={busy || !creds.accountSid || !creds.authToken} onClick={() => run(async () => {
            const r = await api("/admin/integrations/sms", { method: "PUT", body: creds });
            setCreds({ accountSid: "", authToken: "" }); setTrial(r.trial); setNumbers(r.numbers); reload();
          })}>Verificar y conectar</button></div>
        </div>
      ) : null}
      {trial && <p className="warn small">Es una cuenta de prueba de Twilio: solo puede enviar a números verificados y cada texto lleva “Sent from your Twilio trial account”. Actualízala antes de usarla con clientes.</p>}
      {numbers && (
        <div className="stack">
          <span className="lbl">¿Desde qué número salen los textos?</span>
          {numbers.length === 0 && <p className="err small">Esta cuenta no tiene números con SMS. Compra uno en Twilio → Phone Numbers → Buy a number y vuelve aquí.</p>}
          {numbers.map((n) => (
            <button key={n.sid} className={n.number === s.from ? "primary" : "ghost"} disabled={busy} onClick={() => pick(n.sid)}>{n.number}{n.name !== n.number ? ` · ${n.name}` : ""}</button>
          ))}
        </div>
      )}
      {ok && <p className="pos small">{ok}</p>}
      <Err msg={err} />
    </section>
  );
}

// ---------------- WhatsApp ----------------

function WhatsApp() {
  const { data, reload } = useApi<any>("/admin/integrations");
  const [qr, setQr] = useState<{ qr?: string; pairingCode?: string } | null>(null);
  const [phone, setPhone] = useState("");
  const { busy, err, run } = useAction();
  const wa = data?.whatsapp;

  useLive(["whatsapp"], (e) => {
    if (e.data.state === "open") { setQr(null); reload(); }
    else if (e.data.qr || e.data.pairingCode) setQr({ qr: e.data.qr, pairingCode: e.data.pairingCode });
  });
  // fallback polling while a QR is on screen
  useEffect(() => {
    if (!qr) return;
    const i = setInterval(async () => { const s = await api("/admin/integrations/whatsapp/status"); if (s.state === "open") { setQr(null); reload(); } }, 4000);
    return () => clearInterval(i);
  }, [qr]);

  const connect = (withCode: boolean) => run(async () => {
    const r = await api("/admin/integrations/whatsapp/connect", { body: withCode ? { phoneNumber: phone } : {} });
    if (r.state === "open") reload(); else setQr(r);
  });

  if (!data) return null;
  return (
    <section className="card">
      <h3>Número de WhatsApp del negocio</h3>
      <p className="muted small">Opcional. Si lo conectas, aquí reciben sus mensajes los clientes que eligen WhatsApp, salen las campañas y llegan los chats de clientes. Funciona con Evolution API (WhatsApp normal o Business). Recomendado: un número dedicado al negocio.</p>
      {!wa.configured && <p className="err">Evolution API no está configurado en el servidor (EVOLUTION_API_KEY).</p>}
      {wa.state === "open" ? (
        <div className="connected">
          <span className="pos big">● Conectado</span> <b>{wa.number}</b>
          <button className="ghost danger" disabled={busy} onClick={() => confirm("¿Desvincular este número? Podrás conectar otro.") && run(async () => { await api("/admin/integrations/whatsapp/logout", { method: "POST" }); reload(); })}>Desvincular / cambiar número</button>
        </div>
      ) : qr ? (
        <div className="qr-box">
          {qr.qr && <img src={qr.qr} alt="Código QR de WhatsApp" width={260} height={260} />}
          {qr.pairingCode && <p>Código de vinculación: <b className="code">{qr.pairingCode}</b></p>}
          <ol className="small">
            <li>Abre WhatsApp en el teléfono del negocio</li>
            <li>Menú ⋮ / Configuración → <b>Dispositivos vinculados</b> → Vincular dispositivo</li>
            <li>Escanea el código (o elige “vincular con número de teléfono” e ingresa el código)</li>
          </ol>
          <button className="ghost" onClick={() => connect(false)}>Generar nuevo QR</button>
        </div>
      ) : (
        <div className="stack">
          <button className="primary" disabled={busy || !wa.configured} onClick={() => connect(false)}>Conectar con código QR</button>
          <div className="row"><input placeholder="+1 432 555 0123" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <button className="ghost" disabled={busy || !phone || !wa.configured} onClick={() => connect(true)}>Conectar con código de 8 dígitos</button></div>
        </div>
      )}
      <Err msg={err} />
    </section>
  );
}

// ---------------- payments ----------------

const STRIPE_STATUS: Record<string, string> = { not_connected: "No conectado", onboarding: "Falta información", restricted: "Restringido", active: "Activo — aceptando pagos" };
function Payments() {
  const { user } = useAuth();
  const { data, reload } = useApi<any>("/admin/integrations");
  const [sp] = useSearchParams();
  const [pp, setPp] = useState({ clientId: "", secret: "" });
  const [fee, setFee] = useState("");
  const { busy, err, run } = useAction();
  useEffect(() => { if (sp.get("stripe")) reload(); }, [sp]);
  if (!data) return null;
  const st = data.stripe, pal = data.paypal;

  return (
    <>
      <section className="card">
        <h3>Stripe <small className="muted">— tarjeta, Apple Pay, Google Pay, Link y Cash App Pay</small></h3>
        <p className="muted small">El dueño conecta su propia cuenta de Stripe (o crea una) en la página segura de Stripe. No se copian llaves: el dinero va directo a la cuenta del negocio y Stripe le cobra sus comisiones ahí. Activa Apple Pay, Google Pay y Cash App Pay en Stripe → Settings → Payment methods.</p>
        <p>Estado: <b className={st.status === "active" ? "pos" : ""}>{STRIPE_STATUS[st.status] ?? st.status}</b>{st.accountId && <small className="muted"> · {st.accountId}</small>}</p>
        {!st.configured && <p className="err">La plataforma aún no tiene STRIPE_SECRET_KEY configurada.</p>}
        <div className="row">
          {st.status !== "active" && <button className="primary" disabled={busy || !st.configured} onClick={() => run(async () => { const r = await api("/admin/integrations/stripe/onboard", { method: "POST" }); location.href = r.url; })}>{st.accountId ? "Continuar en Stripe" : "Conectar Stripe"}</button>}
          {st.accountId && <button className="ghost" disabled={busy} onClick={() => run(async () => { await api("/admin/integrations/stripe/refresh", { method: "POST" }); reload(); })}>Actualizar estado</button>}
          {st.status === "active" && <a className="btn ghost" href="https://dashboard.stripe.com" target="_blank" rel="noreferrer">Abrir dashboard de Stripe ↗</a>}
        </div>
        {user?.role === "SUPERADMIN" && (
          <div className="row" style={{ marginTop: 12 }}>
            <span className="small">Comisión de plataforma: {(st.platformFeeBps / 100).toFixed(2)}%</span>
            <input className="num" placeholder="%" value={fee} onChange={(e) => setFee(e.target.value)} />
            <button className="ghost sm" onClick={() => run(async () => { await api("/admin/integrations/stripe/fee", { method: "PATCH", body: { platformFeeBps: Math.round(Number(fee) * 100) } }); reload(); })}>Cambiar</button>
          </div>
        )}
      </section>

      <section className="card">
        <h3>PayPal + Venmo</h3>
        <p className="muted small">Crea una app en <a href="https://developer.paypal.com/dashboard/applications" target="_blank" rel="noreferrer">developer.paypal.com</a> con la cuenta Business del negocio y pega el Client ID y Secret. Los botones de PayPal muestran Venmo automáticamente a clientes en EE.UU. que lo tengan. El secret se guarda cifrado.</p>
        {pal.connected ? (
          <div className="connected">
            <span className="pos">● Conectado ({pal.env === "live" ? "producción" : "sandbox"})</span> <small className="muted">{pal.clientId?.slice(0, 12)}…</small>
            <button className="ghost danger sm" onClick={() => run(async () => { await api("/admin/integrations/paypal", { method: "DELETE" }); reload(); })}>Desconectar</button>
          </div>
        ) : (
          <div className="form two">
            <label>Client ID<input value={pp.clientId} onChange={(e) => setPp({ ...pp, clientId: e.target.value })} /></label>
            <label>Secret<input type="password" value={pp.secret} onChange={(e) => setPp({ ...pp, secret: e.target.value })} /></label>
            <div className="row end"><button className="primary" disabled={busy || !pp.clientId || !pp.secret} onClick={() => run(async () => { await api("/admin/integrations/paypal", { method: "PUT", body: pp }); setPp({ clientId: "", secret: "" }); reload(); })}>Verificar y conectar</button></div>
          </div>
        )}
      </section>
      <p className="muted small">Cobros en sitio (efectivo, Zelle, terminal) se registran desde cada cita en la Agenda para que el reporte de ventas quede completo.</p>
      <Err msg={err} />
    </>
  );
}

// ---------------- security / MFA ----------------

function Security() {
  const { user, reload } = useAuth();
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [dis, setDis] = useState({ password: "", code: "" });
  const [ok, setOk] = useState<string | null>(null);
  const { busy, err, run } = useAction();

  return (
    <>
      <section className="card">
        <h3>Verificación en dos pasos (MFA)</h3>
        <p className="muted small">Compatible con Google Authenticator, Microsoft Authenticator, Authy o 1Password.</p>
        {codes ? (
          <div className="stack">
            <p><b>Guarda estos códigos de recuperación</b> en un lugar seguro. Cada uno funciona una sola vez si pierdes tu teléfono.</p>
            <pre className="codes">{codes.join("\n")}</pre>
            <button className="primary" onClick={() => { setCodes(null); reload(); }}>Ya los guardé</button>
          </div>
        ) : user?.mfaEnabled ? (
          <div className="form two">
            <p className="span2 pos">● Activo</p>
            <label>Contraseña<input type="password" value={dis.password} onChange={(e) => setDis({ ...dis, password: e.target.value })} /></label>
            <label>Código actual<input inputMode="numeric" maxLength={6} value={dis.code} onChange={(e) => setDis({ ...dis, code: e.target.value })} /></label>
            <div className="span2 row end"><button className="ghost danger" disabled={busy} onClick={() => run(async () => { await api("/auth/mfa/disable", { body: dis }); setDis({ password: "", code: "" }); reload(); })}>Desactivar MFA</button></div>
          </div>
        ) : setup ? (
          <div className="mfa-setup">
            <img src={setup.qr} alt="QR para app autenticadora" width={220} height={220} />
            <div className="stack">
              <ol className="small"><li>Abre tu app autenticadora y agrega una cuenta escaneando el QR.</li><li>¿No puedes escanear? Escribe esta clave: <code>{setup.secret}</code></li><li>Ingresa el código de 6 dígitos que muestra.</li></ol>
              <input className="code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
              <button className="primary" disabled={busy || code.length !== 6} onClick={() => run(async () => { const r = await api("/auth/mfa/enable", { body: { code } }); setSetup(null); setCode(""); setCodes(r.recoveryCodes); })}>Activar</button>
            </div>
          </div>
        ) : (
          <button className="primary" disabled={busy} onClick={() => run(async () => setSetup(await api("/auth/mfa/setup", { method: "POST" })))}>Configurar MFA</button>
        )}
      </section>
      <section className="card form two">
        <h3 className="span2">Cambiar contraseña</h3>
        <label>Actual<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
        <label>Nueva (mín. 10)<input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
        <div className="span2 row end">{ok && <span className="pos">{ok}</span>}
          <button className="primary" disabled={busy || pw.next.length < 10} onClick={() => run(async () => { await api("/auth/password", { body: pw }); setPw({ current: "", next: "" }); setOk("Contraseña actualizada ✓"); })}>Cambiar</button></div>
      </section>
      <Err msg={err} />
    </>
  );
}
