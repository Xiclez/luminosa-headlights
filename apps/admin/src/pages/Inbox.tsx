import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, CHANNEL_LABEL, money, STATUS_LABEL } from "../api";
import { useAuth } from "../auth";
import { Err, toast, useAction, useApi, useLive } from "../components/ui";
import { BookingForm } from "../components/BookingForm";

type Conv = {
  id: string; status: string; unread: number; lastMessageAt: string; lastPreview: string | null;
  customer: { id: string; name: string; phone: string; tags: string[] }; assignee: { id: string; name: string } | null;
};
type Msg = { id: string; direction: "in" | "out"; body: string; status: string; source: string; channel: string; createdAt: string; user?: { name: string } | null };
type Thread = Conv & {
  messages: Msg[];
  customer: Conv["customer"] & { email: string | null; notes: string | null; marketingOptIn: boolean; bookings: { id: string; code: string; status: string; startsAt: string; totalCents: number; service: { nameEs: string } }[] };
};

// the booking link is this business's own site (same host as the panel)
const QUICK = () => [
  "¡Hola! Gracias por escribirnos 🙌 ¿En qué te podemos ayudar?",
  `Puedes agendar aquí en menos de un minuto: ${location.origin}/#book`,
  "¿Nos compartes año, marca y modelo de tu vehículo para darte el precio exacto?",
];
const time = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
};
const TICK: Record<string, string> = { queued: "🕓", sent: "✓", delivered: "✓✓", read: "✓✓", failed: "⚠" };

export default function Inbox() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [filter, setFilter] = useState<"OPEN" | "PENDING" | "CLOSED" | "">("OPEN");
  const [search, setSearch] = useState("");
  const list = useApi<Conv[]>(`/admin/conversations?${filter ? `status=${filter}&` : ""}search=${encodeURIComponent(search)}`);
  useLive(["message"], () => list.reload());

  // deep link from a booking: /inbox?customer=<id>
  useEffect(() => {
    const cid = sp.get("customer");
    if (!cid || id) return;
    api<{ id: string }>(`/admin/customers/${cid}/conversation`, { method: "POST" })
      .then((c) => nav(`/inbox/${c.id}`, { replace: true }))
      .catch(() => toast("No se pudo abrir el chat de ese cliente"));
  }, [sp, id, nav]);

  return (
    <div className={`inbox${id ? " has-thread" : ""}`}>
      <aside className="conv-list">
        <div className="conv-tools">
          <input placeholder="Buscar nombre o teléfono" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="seg small">{([["OPEN", "Abiertos"], ["PENDING", "Pendientes"], ["CLOSED", "Cerrados"], ["", "Todos"]] as const).map(([k, l]) =>
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
        </div>
        {list.data?.length === 0 && <p className="muted empty">Sin conversaciones.</p>}
        {list.data?.map((c) => (
          <Link key={c.id} to={`/inbox/${c.id}`} className={`conv${c.id === id ? " on" : ""}`}>
            <div className="avatar">{c.customer.name[0]?.toUpperCase()}</div>
            <div className="grow">
              <div className="row between"><b>{c.customer.name}</b><small className="muted">{time(c.lastMessageAt)}</small></div>
              <div className="row between"><small className="muted ellipsis">{c.lastPreview ?? c.customer.phone}</small>{c.unread > 0 && <b className="badge">{c.unread}</b>}</div>
            </div>
          </Link>
        ))}
      </aside>
      {id ? <ThreadView key={id} id={id} onChange={list.reload} /> : <div className="thread empty-state"><p className="muted">Selecciona una conversación</p></div>}
    </div>
  );
}

function ThreadView({ id, onChange }: { id: string; onChange: () => void }) {
  const { can } = useAuth();
  const { data: t, reload, setData } = useApi<Thread>(`/admin/conversations/${id}`);
  const { data: team } = useApi<{ id: string; name: string }[]>("/admin/users/team");
  const [text, setText] = useState("");
  const [card, setCard] = useState(false); // client card as an overlay on narrow screens
  const [booking, setBooking] = useState(false);
  const { busy, err, run } = useAction();
  const end = useRef<HTMLDivElement>(null);

  useLive(["message"], (e) => {
    if (e.data.conversationId !== id) return;
    if (e.data.message) setData((cur) => cur && !cur.messages.some((m) => m.id === e.data.message.id) ? { ...cur, messages: [...cur.messages, e.data.message] } : cur);
    else reload();
  });
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [t?.messages.length]);
  useEffect(() => { onChange(); }, [id]); // unread was cleared server-side

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    run(async () => {
      const m = await api<Msg>(`/admin/conversations/${id}/messages`, { body: { body } });
      setText("");
      setData((cur) => cur && !cur.messages.some((x) => x.id === m.id) ? { ...cur, messages: [...cur.messages, m] } : cur);
    });
  };
  const patch = (body: object) => run(async () => { await api(`/admin/conversations/${id}`, { method: "PATCH", body }); reload(); onChange(); });

  if (!t) return <div className="thread" />;
  return (
    <>
      <section className="thread">
        <header className="thread-head">
          <Link to="/inbox" className="back">‹</Link>
          <div className="grow"><b>{t.customer.name}</b><small className="muted"> {t.customer.phone}</small></div>
          <button className="ghost sm card-toggle" onClick={() => setCard(!card)}>Ficha</button>
          {can("chat.send") && (
            <>
              <select value={t.assignee?.id ?? ""} onChange={(e) => patch({ assigneeId: e.target.value || null })} aria-label="Asignar">
                <option value="">Sin asignar</option>
                {team?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <select value={t.status} onChange={(e) => patch({ status: e.target.value })} aria-label="Estado">
                <option value="OPEN">Abierto</option><option value="PENDING">Pendiente</option><option value="CLOSED">Cerrado</option>
              </select>
            </>
          )}
        </header>
        <div className="msgs">
          {t.messages.map((m) => (
            <div key={m.id} className={`msg ${m.direction}${m.source !== "manual" && m.direction === "out" ? " auto" : ""}`}>
              <p>{m.body}</p>
              <small>
                {m.direction === "out" && (m.source === "automation" ? "Automático · " : m.source === "campaign" ? "Campaña · " : m.user ? `${m.user.name} · ` : "")}
                {m.direction === "out" && m.channel !== "whatsapp" && `${CHANNEL_LABEL[m.channel] ?? m.channel} · `}
                {time(m.createdAt)} {m.direction === "out" && <span className={m.status === "read" ? "read" : m.status === "failed" ? "neg" : ""}>{TICK[m.status]}</span>}
              </small>
              {m.status === "failed" && can("chat.send") && (
                <button className="link small retry" onClick={() => run(async () => { await api(`/admin/messages/${m.id}/retry`, { method: "POST" }); reload(); })}>No se envió · Reintentar</button>
              )}
            </div>
          ))}
          <div ref={end} />
        </div>
        {can("chat.send") && (
          <form className="composer" onSubmit={send}>
            <div className="quick">{QUICK().map((q) => <button type="button" key={q} className="chip" onClick={() => setText(q)}>{q.slice(0, 28)}…</button>)}</div>
            <div className="row">
              <textarea rows={2} placeholder="Escribe un mensaje… (Enter para enviar, Shift+Enter salto de línea)" value={text}
                onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
              <button className="primary" disabled={busy || !text.trim()}>Enviar</button>
            </div>
            <Err msg={err} />
          </form>
        )}
      </section>
      <aside className={`client-card${card ? " open" : ""}`}>
        <button className="ghost sm card-close" onClick={() => setCard(false)}>✕</button>
        <h4>{t.customer.name}</h4>
        <p><a href={`tel:${t.customer.phone}`}>{t.customer.phone}</a></p>
        {t.customer.email && <p className="small">{t.customer.email}</p>}
        <div className="chips">{t.customer.tags.map((x) => <span key={x} className="chip">{x}</span>)}</div>
        {t.customer.notes && <p className="small muted">{t.customer.notes}</p>}
        <p className="small muted">{t.customer.marketingOptIn ? "✓ Acepta promociones" : "No recibe promociones"}</p>
        {can("bookings.write") && <button className="primary sm" onClick={() => setBooking(true)}>+ Agendar cita</button>}
        <h4>Citas</h4>
        {t.customer.bookings.length === 0 && <p className="muted small">Todavía no agenda.</p>}
        {t.customer.bookings.map((b) => (
          <div key={b.id} className="mini-booking">
            <div className="row between"><b>{b.code}</b><span className={`tag st-${b.status}`}>{STATUS_LABEL[b.status]}</span></div>
            <small>{new Date(b.startsAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}</small>
            <small>{b.service.nameEs} · {money(b.totalCents)}</small>
          </div>
        ))}
      </aside>
      {booking && <BookingForm prefill={{ customerId: t.customer.id, name: t.customer.name, phone: t.customer.phone, address: (t.customer.bookings[0] as { address?: string } | undefined)?.address }}
        onClose={() => setBooking(false)} onDone={reload} />}
    </>
  );
}
