import { useMemo, useState } from "react";
import { STATUS_LABEL } from "../api";
import { useAuth } from "../auth";
import { Err, PageHead, useApi, useLive } from "../components/ui";
import { BookingDrawer } from "../components/BookingDrawer";
import { BookingForm } from "../components/BookingForm";
import { BlockModal, blockLabel, blocksOn, localYmd, type Block } from "../components/Availability";

type Booking = {
  id: string; code: string; status: string; startsAt: string; endsAt: string; totalCents: number; paidCents: number; depositCents: number;
  address: string; city: string | null; vehicle: string | null; notes: string | null; addons: { nameEs: string; priceCents: number }[];
  customer: { id: string; name: string; phone: string }; service: { key: string; nameEs: string };
  assignee: { id: string; name: string } | null; alert: string | null;
};
type View = "day" | "week" | "month";

const startOf = (d: Date, v: View) => {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  if (v === "week") x.setDate(x.getDate() - x.getDay());
  if (v === "month") { x.setDate(1); x.setDate(x.getDate() - x.getDay()); }
  return x;
};
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const hm = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

export default function Agenda() {
  const { can, user } = useAuth();
  const [blocking, setBlocking] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // technicians work one day at a time; phones too
  const [view, setView] = useState<View>(() => (innerWidth < 700 || user?.role === "TECHNICIAN" ? "day" : "week"));
  const [cursor, setCursor] = useState(new Date());
  const [open, setOpen] = useState<string | null>(null);

  const { from, days } = useMemo(() => {
    const from = startOf(cursor, view);
    const n = view === "day" ? 1 : view === "week" ? 7 : 42;
    return { from, days: Array.from({ length: n }, (_, i) => addDays(from, i)) };
  }, [cursor, view]);
  const to = addDays(days[days.length - 1], 1);
  const { data, error, reload } = useApi<Booking[]>(`/admin/bookings?from=${from.toISOString()}&to=${to.toISOString()}`);
  useLive(["booking", "alert"], reload);
  const blocks = useApi<Block[]>(`/admin/availability/blocks?from=${localYmd(from)}&to=${localYmd(days[days.length - 1])}`);
  useLive(["availability"], blocks.reload);

  const step = (dir: number) => setCursor((c) => view === "month" ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * (view === "day" ? 1 : 7)));
  const title = view === "month"
    ? cursor.toLocaleDateString("es-MX", { month: "long", year: "numeric" })
    : view === "day" ? cursor.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })
    : `${days[0].toLocaleDateString("es-MX", { day: "numeric", month: "short" })} – ${days[6].toLocaleDateString("es-MX", { day: "numeric", month: "short" })}`;

  const byDay = (d: Date) => (data ?? []).filter((b) => sameDay(new Date(b.startsAt), d));
  const today = new Date();

  return (
    <>
      <PageHead title="Agenda">
        <div className="seg">{(["day", "week", "month"] as View[]).map((v) =>
          <button key={v} className={v === view ? "on" : ""} onClick={() => setView(v)}>{{ day: "Día", week: "Semana", month: "Mes" }[v]}</button>)}
        </div>
        <div className="row">
          <button className="ghost" onClick={() => step(-1)}>‹</button>
          <button className="ghost" onClick={() => setCursor(new Date())}>Hoy</button>
          <button className="ghost" onClick={() => step(1)}>›</button>
        </div>
        {can("bookings.write") && user?.role !== "TECHNICIAN" && <button className="primary" onClick={() => setCreating(true)}>+ Nueva cita</button>}
        {can("settings.manage") && <button className="ghost" onClick={() => setBlocking(view === "day" ? localYmd(cursor) : localYmd(new Date()))}>⛔ Bloquear días u horas</button>}
      </PageHead>
      <h2 className="cal-title">{title}</h2>
      <Err msg={error} />

      {view === "month" ? (
        <div className="month">
          {["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map((d) => <div key={d} className="dow">{d}</div>)}
          {days.map((d) => (
            <div key={d.toISOString()} className={`mday${d.getMonth() !== cursor.getMonth() ? " out" : ""}${sameDay(d, today) ? " today" : ""}`}
              onClick={() => { setCursor(d); setView("day"); }}>
              <span className="num">{d.getDate()}</span>
              {blocksOn(blocks.data, d).map((b) => <div key={b.id} className="pill blocked">⛔ {b.startTime ? blockLabel(b) : "Bloqueado"}</div>)}
              {byDay(d).slice(0, 3).map((b) => <div key={b.id} className={`pill st-${b.status}`}>{hm(b.startsAt)} {b.customer.name.split(" ")[0]}</div>)}
              {byDay(d).length > 3 && <small className="muted">+{byDay(d).length - 3} más</small>}
            </div>
          ))}
        </div>
      ) : (
        <div className={`cols cols-${days.length}`}>
          {days.map((d) => (
            <div key={d.toISOString()} className={`col${sameDay(d, today) ? " today" : ""}`}>
              {view === "week" && <div className="col-head">{d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric" })}</div>}
              {blocksOn(blocks.data, d).map((b) => (
                <div key={b.id} className="blocked-band">⛔ {b.startTime ? `No disponible ${blockLabel(b)}` : "Día bloqueado"}</div>
              ))}
              {byDay(d).length === 0 && !blocksOn(blocks.data, d).some((b) => !b.startTime) && <p className="muted empty">Sin citas</p>}
              {byDay(d).map((b) => (
                <button key={b.id} className={`appt st-${b.status}`} onClick={() => setOpen(b.id)}>
                  <b>{hm(b.startsAt)}</b> <span className="tag">{STATUS_LABEL[b.status]}</span>{b.alert && <span className="tag warn-tag">⚠ revisar</span>}
                  <div>{b.customer.name}</div>
                  <small>{b.service.nameEs}{b.vehicle ? ` · ${b.vehicle}` : ""}</small>
                  <small>📍 {b.address}{b.city ? `, ${b.city}` : ""}</small>
                  {b.assignee && <small>👤 {b.assignee.name}</small>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      {blocking && <BlockModal initialDate={blocking} onClose={() => setBlocking(null)} onSaved={() => { blocks.reload(); reload(); }} />}
      {creating && <BookingForm onClose={() => setCreating(false)} onDone={reload} />}
      {open && <BookingDrawer id={open} onClose={() => setOpen(null)} onChange={reload} />}
    </>
  );
}
