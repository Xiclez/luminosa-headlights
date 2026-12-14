import { useState } from "react";
import { api, STATUS_LABEL } from "../api";
import { useAuth } from "../auth";
import { Err, Modal, useAction, useApi, useLive } from "./ui";
import { BookingDrawer } from "./BookingDrawer";

export type Block = { id: string; startDate: string; endDate: string; startTime: string | null; endTime: string | null };
type Conflict = { id: string; code: string; startsAt: string; status: string; customer: string; phone: string };

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
export const localYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const blockLabel = (b: Block) => (b.startTime ? `${b.startTime}–${b.endTime}` : "Todo el día");
export const blocksOn = (blocks: Block[] | null, date: Date) => {
  const d = localYmd(date);
  return (blocks ?? []).filter((b) => d >= b.startDate && d <= b.endDate);
};
export const describeRange = (b: Block) =>
  b.startDate === b.endDate ? fmtDate(b.startDate) : `${fmtDate(b.startDate)} → ${fmtDate(b.endDate)}`;

/** Add an exception (time off). The reason is intentionally not asked. */
export function BlockModal({ initialDate, onClose, onSaved }: { initialDate?: string; onClose: () => void; onSaved: () => void }) {
  const today = localYmd(new Date());
  const [f, setF] = useState({ startDate: initialDate ?? today, endDate: initialDate ?? today, allDay: true, startTime: "13:00", endTime: "19:00" });
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const { busy, err, run } = useAction();

  const save = () => run(async () => {
    const r = await api<{ conflicts: Conflict[] }>("/admin/availability/blocks", {
      body: { startDate: f.startDate, endDate: f.endDate < f.startDate ? f.startDate : f.endDate, ...(f.allDay ? {} : { startTime: f.startTime, endTime: f.endTime }) },
    });
    onSaved();
    if (r.conflicts.length) setConflicts(r.conflicts); else onClose();
  });

  if (conflicts) return (
    <Modal title="Excepción guardada" onClose={onClose}>
      <p>Ya no se podrán agendar citas en ese horario. <b>Ojo:</b> hay {conflicts.length} cita{conflicts.length > 1 ? "s" : ""} que ya estaba{conflicts.length > 1 ? "n" : ""} agendada{conflicts.length > 1 ? "s" : ""}. No se cancelan solas: reprográmalas aquí mismo.</p>
      <div className="stack" style={{ marginTop: 12 }}>
        {conflicts.map((c) => (
          <div key={c.id} className="row between small conflict">
            <span><b>{c.code}</b> · {c.customer} · <a href={`tel:${c.phone}`}>{c.phone}</a></span>
            <span>{new Date(c.startsAt).toLocaleString("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {STATUS_LABEL[c.status]}</span>
            <button className="primary sm" onClick={() => setMoving(c.id)}>Reprogramar</button>
          </div>
        ))}
      </div>
      {moving && <BookingDrawer id={moving} initialView="reschedule" onClose={() => setMoving(null)} onChange={() => { setConflicts((cs) => cs?.filter((x) => x.id !== moving) ?? null); onSaved(); }} />}
      <div className="row end"><button className="primary" onClick={onClose}>Entendido</button></div>
    </Modal>
  );

  return (
    <Modal title="Bloquear disponibilidad" onClose={onClose}>
      <div className="form">
        <p className="muted small">Los clientes no podrán agendar en estas fechas u horas. Útil para vacaciones, días festivos, incapacidad o cualquier día que no se trabaje.</p>
        <div className="row two-col">
          <label>Desde<input type="date" min={today} value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate })} /></label>
          <label>Hasta (incluido)<input type="date" min={f.startDate} value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></label>
        </div>
        <div className="seg">
          <button className={f.allDay ? "on" : ""} onClick={() => setF({ ...f, allDay: true })}>Todo el día</button>
          <button className={!f.allDay ? "on" : ""} onClick={() => setF({ ...f, allDay: false })}>Solo unas horas</button>
        </div>
        {!f.allDay && (
          <div className="row two-col">
            <label>De<input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></label>
            <label>A<input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></label>
          </div>
        )}
        {!f.allDay && <p className="muted small">Se bloquean los horarios que empiezan dentro de ese rango, en cada día seleccionado.</p>}
        <Err msg={err} />
        <button className="primary" disabled={busy} onClick={save}>Bloquear</button>
      </div>
    </Modal>
  );
}

export function BlockList() {
  const { can } = useAuth();
  const { data, reload } = useApi<Block[]>("/admin/availability/blocks");
  const [adding, setAdding] = useState(false);
  const { err, run } = useAction();
  useLive(["availability"], reload);
  return (
    <section className="card">
      <div className="row between"><h3>Excepciones y días libres</h3>{can("settings.manage") && <button className="primary sm" onClick={() => setAdding(true)}>+ Agregar excepción</button>}</div>
      {data?.length === 0 && <p className="muted small">No hay excepciones próximas. Se trabaja según el horario semanal.</p>}
      <div className="stack">
        {data?.map((b) => (
          <div key={b.id} className="row between block-row">
            <span><b>{describeRange(b)}</b> <span className="tag blocked">{blockLabel(b)}</span></span>
            {can("settings.manage") && <button className="ghost sm danger" onClick={() => run(async () => { await api(`/admin/availability/blocks/${b.id}`, { method: "DELETE" }); reload(); })}>Quitar</button>}
          </div>
        ))}
      </div>
      <Err msg={err} />
      {adding && <BlockModal onClose={() => setAdding(false)} onSaved={reload} />}
    </section>
  );
}
