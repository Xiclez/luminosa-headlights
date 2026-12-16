import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, CHANNEL_LABEL, money, STATUS_LABEL } from "../api";
import { useAuth } from "../auth";
import { Err, Modal, PageHead, toast, useAction, useApi } from "../components/ui";
import { BookingForm } from "../components/BookingForm";

type Customer = {
  id: string; name: string; phone: string; email: string | null; tags: string[]; lang: string; channel: string; marketingOptIn: boolean; notes: string | null;
  createdAt: string; _count: { bookings: number }; bookings: { startsAt: string }[];
};
type Detail = Omit<Customer, "bookings"> & {
  spentCents: number; conversationId: string | null;
  bookings: { id: string; code: string; status: string; startsAt: string; totalCents: number; address: string; city: string | null; vehicle: string | null; rating: number | null; service: { nameEs: string } }[];
};
const PAGE = 50;
const hiddenTags = ["demo", "review_pending"];

export default function Customers() {
  const { can } = useAuth();
  const [search, setSearch] = useState("");
  const [take, setTake] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, error, reload } = useApi<{ items: Customer[]; total: number }>(`/admin/customers?take=${take}&search=${encodeURIComponent(search)}`);
  useEffect(() => setTake(PAGE), [search]);

  return (
    <>
      <PageHead title="Clientes">
        <input placeholder="Buscar nombre, teléfono o correo…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {can("customers.write") && <button className="primary" onClick={() => setCreating(true)}>+ Cliente</button>}
      </PageHead>
      <Err msg={error} />
      <div className="card flush">
        <table className="tbl clickable">
          <thead><tr><th>Nombre</th><th className="hide-sm">Teléfono</th><th className="hide-sm">Etiquetas</th><th>Citas</th><th className="hide-sm">Última visita</th><th>Promos</th></tr></thead>
          <tbody>
            {data?.items.length === 0 && <tr><td colSpan={6} className="muted">Sin resultados.</td></tr>}
            {data?.items.map((c) => (
              <tr key={c.id} onClick={() => setOpen(c.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(c.id)}>
                <td><b>{c.name}</b><small className="muted block">{c.email ?? <span className="show-sm">{c.phone}</span>}</small></td>
                <td className="hide-sm">{c.phone}</td>
                <td className="hide-sm">{c.tags.filter((t) => !hiddenTags.includes(t)).map((t) => <span key={t} className="chip sm">{t}</span>)}</td>
                <td>{c._count.bookings}</td>
                <td className="hide-sm">{c.bookings[0] ? new Date(c.bookings[0].startsAt).toLocaleDateString("es-MX") : "—"}</td>
                <td>{c.marketingOptIn ? <span className="pos">Sí</span> : <span className="muted">No</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pad row between">
          <span className="muted small">{data?.items.length ?? 0} de {data?.total ?? 0} clientes</span>
          {data && data.items.length < data.total && <button className="ghost sm" onClick={() => setTake((t) => t + PAGE)}>Cargar más</button>}
        </div>
      </div>
      {open && <CustomerDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />}
      {creating && <NewCustomer onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); reload(); setOpen(id); }} />}
    </>
  );
}

/** Everything about one customer in one panel: contact, history, chat, book again. */
function CustomerDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const nav = useNavigate();
  const { data: c, reload } = useApi<Detail>(`/admin/customers/${id}`);
  const [f, setF] = useState<{ name: string; email: string; tags: string; notes: string; lang: string; channel: string; marketingOptIn: boolean } | null>(null);
  const [booking, setBooking] = useState(false);
  const { busy, err, run } = useAction();
  useEffect(() => { if (c) setF({ name: c.name, email: c.email ?? "", tags: c.tags.filter((t) => !hiddenTags.includes(t)).join(", "), notes: c.notes ?? "", lang: c.lang, channel: c.channel, marketingOptIn: c.marketingOptIn }); }, [c]);
  if (!c || !f) return null;
  const dirty = f.name !== c.name || f.email !== (c.email ?? "") || f.notes !== (c.notes ?? "") || f.lang !== c.lang || f.channel !== c.channel || f.marketingOptIn !== c.marketingOptIn
    || f.tags !== c.tags.filter((t) => !hiddenTags.includes(t)).join(", ");
  const last = c.bookings[0];

  const save = () => run(async () => {
    const keep = c.tags.filter((t) => hiddenTags.includes(t));
    await api(`/admin/customers/${c.id}`, {
      method: "PATCH",
      body: { name: f.name, email: f.email || null, notes: f.notes || null, lang: f.lang, channel: f.channel, marketingOptIn: f.marketingOptIn, tags: [...keep, ...f.tags.split(",").map((t) => t.trim()).filter(Boolean)] },
    });
    reload(); onChanged(); toast("Cliente actualizado");
  });

  return (
    <Modal title={c.name} onClose={onClose} side>
      <div className="bdrawer">
        <div className="row">
          <a className="btn ghost sm" href={`tel:${c.phone}`}>📞 {c.phone}</a>
          {can("chat.read") && <button className="ghost sm" onClick={() => run(async () => { const r = await api<{ id: string }>(`/admin/customers/${c.id}/conversation`, { method: "POST" }); nav(`/inbox/${r.id}`); })}>💬 Chat</button>}
          {can("bookings.write") && <button className="primary sm" onClick={() => setBooking(true)}>+ Agendar</button>}
        </div>
        <div className="kpis mini">
          <div className="kpi"><span>Citas</span><b>{c.bookings.length}</b></div>
          <div className="kpi"><span>Ha pagado</span><b>{money(c.spentCents)}</b></div>
          <div className="kpi"><span>Cliente desde</span><b className="small-b">{new Date(c.createdAt).toLocaleDateString("es-MX", { month: "short", year: "numeric" })}</b></div>
        </div>

        {can("customers.write") ? (
          <div className="form">
            <div className="row two-col">
              <label>Nombre<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label>Correo<input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
            </div>
            <div className="row two-col">
              <label>Etiquetas<input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="vip, flotilla" /></label>
              <label>Idioma<select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value })}><option value="en">English</option><option value="es">Español</option></select></label>
            </div>
            <label>Recibe confirmaciones y recordatorios por<ChannelSelect value={f.channel} onChange={(channel) => setF({ ...f, channel })} /></label>
            <label>Notas<textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={f.marketingOptIn} onChange={(e) => setF({ ...f, marketingOptIn: e.target.checked })} /> Aceptó recibir promociones</label>
            <Err msg={err} />
            {dirty && <div className="row end"><button className="primary sm" disabled={busy} onClick={save}>Guardar cambios</button></div>}
          </div>
        ) : <p className="muted small">{c.notes}</p>}

        <h4>Historial</h4>
        {c.bookings.length === 0 && <p className="muted small">Todavía no ha agendado.</p>}
        {c.bookings.map((b) => (
          <div key={b.id} className="mini-booking">
            <div className="row between"><b>{new Date(b.startsAt).toLocaleDateString("es-MX", { dateStyle: "medium" })}</b><span className={`tag st-${b.status}`}>{STATUS_LABEL[b.status]}</span></div>
            <small>{b.service.nameEs}{b.vehicle ? ` · ${b.vehicle}` : ""} · {money(b.totalCents)}{b.rating ? ` · ${"★".repeat(b.rating)}` : ""}</small>
            <small>📍 {b.address}{b.city ? `, ${b.city}` : ""}</small>
          </div>
        ))}
      </div>
      {booking && <BookingForm prefill={{ customerId: c.id, name: c.name, phone: c.phone, address: last?.address, city: last?.city ?? undefined, vehicle: last?.vehicle ?? undefined }}
        onClose={() => setBooking(false)} onDone={() => { reload(); onChanged(); }} />}
    </Modal>
  );
}

function NewCustomer({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", lang: "en", channel: "sms", marketingOptIn: false });
  const { busy, err, run } = useAction();
  return (
    <Modal title="Nuevo cliente" onClose={onClose}>
      <div className="form">
        <label>Nombre<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
        <label>Teléfono<input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="(432) 555-0123" /></label>
        <label>Correo (opcional)<input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Idioma<select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value })}><option value="en">English</option><option value="es">Español</option></select></label>
        <label>Recibe confirmaciones por<ChannelSelect value={f.channel} onChange={(channel) => setF({ ...f, channel })} /></label>
        <label className="check"><input type="checkbox" checked={f.marketingOptIn} onChange={(e) => setF({ ...f, marketingOptIn: e.target.checked })} /> El cliente aceptó recibir promociones</label>
        <Err msg={err} />
        <button className="primary" disabled={busy || !f.name || !f.phone} onClick={() => run(async () => {
          const c = await api<{ id: string }>("/admin/customers", { body: { ...f, email: f.email || undefined } });
          onSaved(c.id);
        })}>Guardar</button>
      </div>
    </Modal>
  );
}

const ChannelSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)}>
    {Object.entries(CHANNEL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
  </select>
);
