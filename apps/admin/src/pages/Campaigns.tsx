import { useEffect, useState } from "react";
import { api } from "../api";
import { Err, Modal, PageHead, toast, useAction, useApi, useLive } from "../components/ui";
import { CUSTOMER_FIELDS, preview, readable } from "../components/Placeholders";
import { VarEditor } from "../components/VarEditor";

type Campaign = {
  id: string; name: string; body: string; bodyEn: string | null; status: string; scheduledAt: string | null; createdAt: string;
  sentCount: number; failedCount: number; totalCount: number; audience: Audience;
};
type Audience = { tags?: string[]; lang?: "en" | "es"; lastBookingBeforeDays?: number; hasBooked?: boolean };
const STATUS: Record<string, string> = { DRAFT: "Borrador", SCHEDULED: "Programada", SENDING: "Enviando", SENT: "Enviada", CANCELLED: "Cancelada" };

// audiences in plain words; each maps onto the existing audience filters
const PRESETS: { key: string; label: string; hint: string; audience: Audience }[] = [
  { key: "all", label: "Todos", hint: "Todos los clientes que aceptaron promociones", audience: {} },
  { key: "buyers", label: "Ya compraron", hint: "Clientes con al menos un servicio terminado", audience: { hasBooked: true } },
  { key: "winback", label: "Sin volver 6+ meses", hint: "Para recuperar clientes: su última cita fue hace más de 6 meses", audience: { lastBookingBeforeDays: 180 } },
];

export default function Campaigns() {
  const { data, error, reload, setData } = useApi<Campaign[]>("/admin/campaigns");
  const [creating, setCreating] = useState(false);
  const { err, run } = useAction();
  useLive(["campaign"], (e) => setData((cur) => cur?.map((c) => c.id === e.data.id ? { ...c, sentCount: e.data.sent, failedCount: e.data.failed, totalCount: e.data.total, status: e.data.sent + e.data.failed >= e.data.total ? "SENT" : "SENDING" } : c) ?? null));

  return (
    <>
      <PageHead title="Campañas"><button className="primary" onClick={() => setCreating(true)}>+ Nueva campaña</button></PageHead>
      <p className="muted small help">Promociones y avisos por WhatsApp a tus clientes. Solo llegan a quienes aceptaron recibir promociones, y quien responda STOP o BAJA deja de recibirlas. Los mensajes salen espaciados para proteger tu número.</p>
      <Err msg={error ?? err} />
      <div className="card flush">
        <table className="tbl">
          <thead><tr><th>Campaña</th><th>Estado</th><th>Progreso</th><th className="hide-sm">Fecha</th><th /></tr></thead>
          <tbody>
            {data?.length === 0 && <tr><td colSpan={5} className="muted">Aún no hay campañas.</td></tr>}
            {data?.map((c) => (
              <tr key={c.id}>
                <td><b>{c.name}</b><small className="muted block ellipsis">{readable(c.body, CUSTOMER_FIELDS)}</small>{c.bodyEn && <small className="muted"> · EN ✓</small>}</td>
                <td><span className={`tag c-${c.status}`}>{STATUS[c.status]}</span></td>
                <td>{c.totalCount ? <>{c.sentCount}/{c.totalCount}{c.failedCount ? <span className="neg"> · {c.failedCount} fallidos</span> : null}<div className="meter"><i style={{ width: `${((c.sentCount + c.failedCount) / c.totalCount) * 100}%` }} /></div></> : "—"}</td>
                <td className="hide-sm">{new Date(c.scheduledAt ?? c.createdAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}</td>
                <td className="row">
                  {c.status === "DRAFT" && <button className="primary sm" onClick={() => run(async () => { await api(`/admin/campaigns/${c.id}/send`, { method: "POST" }); reload(); toast("Campaña en camino"); })}>Enviar</button>}
                  {["DRAFT", "SCHEDULED", "SENDING"].includes(c.status) && <button className="ghost sm danger" onClick={() => confirm(`¿Cancelar "${c.name}"?${c.status === "SENDING" ? " Los mensajes ya enviados no se pueden retirar." : ""}`) && run(async () => { await api(`/admin/campaigns/${c.id}/cancel`, { method: "POST" }); reload(); })}>Cancelar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {creating && <Composer onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
    </>
  );
}

function Composer({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [es, setEs] = useState("Hola {{first}} 👋 Este mes tenemos 20% de descuento en restauración de faros de niebla. Responde a este mensaje para apartar tu cita.\n\nResponde STOP para no recibir promociones.");
  const [en, setEn] = useState("Hi {{first}} 👋 This month fog light restoration is 20% off. Reply to this message to book your spot.\n\nReply STOP to opt out.");
  const [lang, setLang] = useState<"es" | "en">("es");
  const [preset, setPreset] = useState("all");
  const [tags, setTags] = useState<string[]>([]);
  const [more, setMore] = useState<{ lang?: "en" | "es"; days?: number }>({});
  const [when, setWhen] = useState("");
  const [name, setName] = useState("");
  const [reach, setReach] = useState<{ count: number; en: number; sample: { name: string; phone: string }[] } | null>(null);
  const { data: allTags } = useApi<{ tag: string; count: number }[]>("/admin/customers/tags");
  const { busy, err, run } = useAction();

  const base = PRESETS.find((p) => p.key === preset)!.audience;
  const audience: Audience = {
    ...base, ...(tags.length ? { tags } : {}), ...(more.lang ? { lang: more.lang } : {}),
    ...(more.days ? { lastBookingBeforeDays: more.days } : {}),
  };

  useEffect(() => {
    const t = setTimeout(() => api("/admin/campaigns/preview", { body: { audience } }).then(setReach).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [JSON.stringify(audience)]);

  const payload = (scheduled: boolean) => ({ name: name || undefined, body: es, bodyEn: en.trim() ? en : null, audience, scheduledAt: scheduled && when ? new Date(when).toISOString() : null });
  const send = () => run(async () => {
    const c = await api<Campaign>("/admin/campaigns", { body: payload(true) });
    await api(`/admin/campaigns/${c.id}/send`, { method: "POST" });
    toast(when ? "Campaña programada" : `Enviando a ${reach?.count} clientes`);
    onSaved();
  });
  const draft = () => run(async () => { await api("/admin/campaigns", { body: payload(false) }); onSaved(); });

  const sampleName = reach?.sample[0]?.name;
  const fields = CUSTOMER_FIELDS.map((f) => sampleName ? { ...f, es: f.key === "first" ? sampleName.split(" ")[0] : sampleName, en: f.key === "first" ? sampleName.split(" ")[0] : sampleName } : f);
  const enMissing = (reach?.en ?? 0) > 0 && !en.trim();

  return (
    <Modal title="Nueva campaña" onClose={onClose} wide>
      <div className="drawer">
        <div className="form">
          <span className="lbl">¿A quién?</span>
          <div className="preset-row">
            {PRESETS.map((p) => (
              <button key={p.key} className={`preset${preset === p.key ? " on" : ""}`} onClick={() => setPreset(p.key)}>
                <b>{p.label}</b><small>{p.hint}</small>
              </button>
            ))}
          </div>
          {!!allTags?.length && (
            <div className="chips">
              <span className="muted small">Solo con etiqueta:</span>
              {allTags.map((t) => (
                <button key={t.tag} className={`chip pick${tags.includes(t.tag) ? " on" : ""}`} onClick={() => setTags((x) => x.includes(t.tag) ? x.filter((y) => y !== t.tag) : [...x, t.tag])}>{t.tag} · {t.count}</button>
              ))}
            </div>
          )}
          <details>
            <summary className="muted small">Más filtros y opciones</summary>
            <div className="stack" style={{ marginTop: 8 }}>
              <label>Idioma del cliente<select value={more.lang ?? ""} onChange={(e) => setMore({ ...more, lang: (e.target.value || undefined) as Audience["lang"] })}><option value="">Todos</option><option value="es">Solo español</option><option value="en">Solo inglés</option></select></label>
              <label>Sin volver desde hace (días)<input type="number" min={1} value={more.days ?? ""} onChange={(e) => setMore({ ...more, days: e.target.value ? Number(e.target.value) : undefined })} placeholder="ej. 90" /></label>
              <label>Programar envío<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
              <label>Nombre interno (opcional)<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Se pone solo si lo dejas vacío" /></label>
            </div>
          </details>

          <div className="seg small" style={{ marginTop: 6 }}>
            <button className={lang === "es" ? "on" : ""} onClick={() => setLang("es")}>Mensaje en español</button>
            <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>In English {enMissing && "⚠"}</button>
          </div>
          <VarEditor key={lang} value={lang === "es" ? es : en} fields={CUSTOMER_FIELDS} rows={6} onChange={lang === "es" ? setEs : setEn} />
          {enMissing && <p className="warn small">{reach!.en} clientes hablan inglés: si dejas vacío el mensaje en inglés, recibirán el de español.</p>}
        </div>
        <div className="form">
          <span className="lbl">Así llega {lang === "es" ? "(español)" : "(inglés)"}</span>
          <div className="wa-bubble">{preview(lang === "es" ? es : en || es, fields, lang)}</div>
          <div className="preview-box">
            <b>{reach?.count ?? "…"} destinatarios</b>{reach ? <small className="muted"> · {reach.en} en inglés</small> : null}
            {reach?.sample.map((s) => <small key={s.phone} className="block muted">{s.name} · {s.phone}</small>)}
          </div>
        </div>
      </div>
      <Err msg={err} />
      <div className="row end">
        <button className="ghost" disabled={busy} onClick={draft}>Guardar borrador</button>
        <button className="primary" disabled={busy || !es.trim() || !reach?.count} onClick={send}>
          {when ? `Programar para ${reach?.count ?? 0} clientes` : `Enviar a ${reach?.count ?? 0} clientes`}
        </button>
      </div>
    </Modal>
  );
}
