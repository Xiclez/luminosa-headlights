import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

const localYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Slot = { time: string; available: boolean };
const label = (hm: string) => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

/** Day strip + free start times. Tapping a time picks it (no extra "OK" button). */
export function SlotPicker({ value, onPick, ignore, days = 28 }: {
  value?: { date: string; time: string } | null; onPick: (date: string, time: string) => void; ignore?: string; days?: number;
}) {
  const list = useMemo(() => Array.from({ length: days }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), [days]);
  const [date, setDate] = useState(value?.date ?? localYmd(list[0]));
  const [slots, setSlots] = useState<Slot[] | null>(null);

  useEffect(() => {
    setSlots(null);
    api<{ slots: Slot[] }>(`/admin/availability/slots?date=${date}${ignore ? `&ignore=${ignore}` : ""}`).then((r) => setSlots(r.slots)).catch(() => setSlots([]));
  }, [date, ignore]);

  return (
    <div className="slot-picker">
      <div className="day-strip">
        {list.map((d) => {
          const k = localYmd(d);
          return (
            <button key={k} type="button" className={`day-chip${k === date ? " on" : ""}`} onClick={() => setDate(k)}>
              <small>{d.toLocaleDateString("es-MX", { weekday: "short" })}</small><b>{d.getDate()}</b><small>{d.toLocaleDateString("es-MX", { month: "short" })}</small>
            </button>
          );
        })}
      </div>
      <div className="slot-grid">
        {slots === null && <span className="muted small">Cargando horarios…</span>}
        {slots?.length === 0 && <span className="muted small">No se trabaja este día.</span>}
        {slots?.map((s) => (
          <button key={s.time} type="button" disabled={!s.available}
            className={`slot-chip${value?.date === date && value?.time === s.time ? " on" : ""}`}
            onClick={() => onPick(date, s.time)}>{label(s.time)}</button>
        ))}
      </div>
    </div>
  );
}
