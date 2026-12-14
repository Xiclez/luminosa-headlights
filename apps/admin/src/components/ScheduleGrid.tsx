import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { Err, useAction, useApi } from "./ui";

/**
 * Weekly working hours as a paintable grid (30-min cells). Drag to paint or erase a rectangle —
 * one stretch per day ("corrido") or several ("quebrado"). Appointment start times are derived
 * from the painted shifts and the appointment length, and previewed in the grid.
 */
type Shift = [string, string];
type Schedule = { slotMinutes: number; hours: Record<string, Shift[]> };

const STEP = 30;
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const LENGTHS = [30, 45, 60, 75, 90, 120, 150, 180];

const toMin = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
const toHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const label = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };

type Cells = Record<number, Set<number>>; // weekday -> set of cell start minutes

function shiftsOf(cells: Set<number>): [number, number][] {
  const out: [number, number][] = [];
  for (const m of [...cells].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] === m) last[1] = m + STEP; else out.push([m, m + STEP]);
  }
  return out;
}
const startsOf = (shifts: [number, number][], len: number) =>
  shifts.flatMap(([a, b]) => { const r: number[] = []; for (let t = a; t + len <= b; t += len) r.push(t); return r; });

function fromSchedule(s: Schedule): Cells {
  const cells: Cells = {};
  for (const d of ORDER) {
    cells[d] = new Set();
    for (const [a, b] of s.hours[d] ?? []) for (let m = Math.floor(toMin(a) / STEP) * STEP; m < toMin(b); m += STEP) cells[d].add(m);
  }
  return cells;
}
const fill = (days: number[], ranges: [string, string][]): Cells => {
  const c: Cells = Object.fromEntries(ORDER.map((d) => [d, new Set<number>()]));
  for (const d of days) for (const [a, b] of ranges) for (let m = toMin(a); m < toMin(b); m += STEP) c[d].add(m);
  return c;
};

const PRESETS: { label: string; cells: () => Cells }[] = [
  { label: "Corrido L–V 9am–6pm", cells: () => fill([1, 2, 3, 4, 5], [["09:00", "18:00"]]) },
  { label: "Corrido L–S 9am–7:30pm", cells: () => fill([1, 2, 3, 4, 5, 6], [["09:00", "19:30"]]) },
  { label: "Quebrado L–V 9–1 y 3–7", cells: () => fill([1, 2, 3, 4, 5], [["09:00", "13:00"], ["15:00", "19:00"]]) },
  { label: "L–V + sábado medio día", cells: () => { const c = fill([1, 2, 3, 4, 5], [["09:00", "18:00"]]); fill([6], [["09:00", "13:00"]])[6].forEach((m) => c[6].add(m)); return c; } },
];

export function ScheduleGrid() {
  const { data, reload } = useApi<Schedule>("/admin/availability/schedule");
  const [cells, setCells] = useState<Cells | null>(null);
  const [len, setLen] = useState(90);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const { busy, err, run } = useAction();
  const drag = useRef<{ d: number; m: number; on: boolean; base: Cells } | null>(null);
  const [hover, setHover] = useState<{ d0: number; d1: number; m0: number; m1: number } | null>(null);
  // touch screens: by default a tap toggles one cell and the finger scrolls; "paint" mode enables dragging
  const coarse = useMemo(() => matchMedia("(pointer: coarse)").matches, []);
  const [paint, setPaint] = useState(!coarse);
  const tap = useRef<{ d: number; m: number; x: number; y: number } | null>(null);

  useEffect(() => { if (data) { setCells(fromSchedule(data)); setLen(data.slotMinutes); setDirty(false); } }, [data]);

  // visible range: 6am–10pm, stretched if the saved hours go beyond (fixed while painting)
  const [from, to] = useMemo(() => {
    let a = 6 * 60, b = 22 * 60;
    for (const sh of Object.values(data?.hours ?? {})) for (const [x, y] of sh) { a = Math.min(a, Math.floor(toMin(x) / 60) * 60); b = Math.max(b, Math.ceil(toMin(y) / 60) * 60); }
    return [a, b];
  }, [data]);
  const rows = useMemo(() => Array.from({ length: (to - from) / STEP }, (_, i) => from + i * STEP), [from, to]);

  const perDay = useMemo(() => {
    if (!cells) return {};
    return Object.fromEntries(ORDER.map((d) => {
      const shifts = shiftsOf(cells[d]);
      return [d, { shifts, starts: new Set(startsOf(shifts, len)), short: shifts.some(([a, b]) => b - a < len) }];
    })) as Record<number, { shifts: [number, number][]; starts: Set<number>; short: boolean }>;
  }, [cells, len]);

  const update = (c: Cells) => { setCells(c); setDirty(true); };

  const applyRect = (d1: number, m1: number) => {
    const s = drag.current!;
    const [i0, i1] = [ORDER.indexOf(s.d), ORDER.indexOf(d1)].sort((a, b) => a - b);
    const [lo, hi] = [Math.min(s.m, m1), Math.max(s.m, m1)];
    const next: Cells = Object.fromEntries(ORDER.map((d) => [d, new Set(s.base[d])]));
    for (const d of ORDER.slice(i0, i1 + 1)) for (let m = lo; m <= hi; m += STEP) s.on ? next[d].add(m) : next[d].delete(m);
    update(next);
    setHover({ d0: i0, d1: i1, m0: lo, m1: hi });
  };

  const cellAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const c = el?.closest<HTMLElement>("[data-cell]");
    return c ? { d: Number(c.dataset.d), m: Number(c.dataset.m) } : null;
  };
  const down = (e: React.PointerEvent, d: number, m: number) => {
    if (!cells) return;
    if (e.pointerType === "touch" && !paint) { tap.current = { d, m, x: e.clientX, y: e.clientY }; return; }
    e.preventDefault();
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    drag.current = { d, m, on: !cells[d].has(m), base: cells };
    applyRect(d, m);
  };
  const move = (e: React.PointerEvent) => {
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > 8) tap.current = null;
    if (!drag.current) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c) applyRect(c.d, c.m);
  };
  useEffect(() => {
    const up = () => {
      const t = tap.current; tap.current = null;
      if (t) setCells((cur) => {
        if (!cur) return cur;
        const day = new Set(cur[t.d]); day.has(t.m) ? day.delete(t.m) : day.add(t.m);
        setDirty(true);
        return { ...cur, [t.d]: day };
      });
      drag.current = null; setHover(null);
    };
    const cancel = () => { tap.current = null; drag.current = null; setHover(null); }; // browser took over to scroll
    addEventListener("pointerup", up); addEventListener("pointercancel", cancel);
    return () => { removeEventListener("pointerup", up); removeEventListener("pointercancel", cancel); };
  }, []);

  const copyDay = (src: number, targets: number[]) => cells && update(Object.fromEntries(ORDER.map((d) => [d, targets.includes(d) ? new Set(cells[src]) : new Set(cells[d])])));
  const clearDay = (d: number) => cells && update({ ...cells, [d]: new Set() });

  const save = () => run(async () => {
    if (!cells) return;
    const hours = Object.fromEntries(ORDER.map((d) => [String(d), shiftsOf(cells[d]).map(([a, b]) => [toHm(a), toHm(b)])]));
    const closedWeekdays = ORDER.filter((d) => !cells[d].size);
    await api("/admin/settings", { method: "PATCH", body: { settings: { hours, slotMinutes: len, closedWeekdays } } });
    await reload();
    setSaved(true); setTimeout(() => setSaved(false), 2500);
  });

  if (!cells) return null;
  const total = ORDER.reduce((n, d) => n + (perDay[d]?.starts.size ?? 0), 0);

  return (
    <section className="card">
      <div className="row between wrap">
        <div>
          <h3>Horario de trabajo</h3>
          <p className="muted small">Arrastra sobre la cuadrícula para marcar cuándo se trabaja; arrastra sobre lo marcado para borrarlo. Puedes seleccionar varios días a la vez. Un día puede tener un solo turno (corrido) o varios (quebrado, ej. 9–1 y 3–7).</p>
        </div>
        <label className="len">Duración de cada cita
          <select value={len} onChange={(e) => { setLen(Number(e.target.value)); setDirty(true); }}>
            {LENGTHS.map((l) => <option key={l} value={l}>{l < 60 ? `${l} min` : `${Math.floor(l / 60)} h${l % 60 ? ` ${l % 60} min` : ""}`}</option>)}
          </select>
        </label>
      </div>

      <div className="row presets">
        <span className="muted small">Atajos:</span>
        {PRESETS.map((p) => <button key={p.label} className="chip" onClick={() => update(p.cells())}>{p.label}</button>)}
        <button className="chip" onClick={() => copyDay(1, [2, 3, 4, 5])}>Copiar lunes a Mar–Vie</button>
        <button className="chip danger" onClick={() => update(Object.fromEntries(ORDER.map((d) => [d, new Set<number>()])))}>Limpiar todo</button>
      </div>
      {coarse && (
        <div className="row paint-toggle">
          <button className={`chip${paint ? " on" : ""}`} onClick={() => setPaint(!paint)}>{paint ? "✏️ Pintando — toca aquí para volver a desplazar" : "✏️ Pintar arrastrando"}</button>
          {!paint && <span className="muted small">Toca una celda para marcarla o quitarla.</span>}
        </div>
      )}

      <div className="sgrid-wrap">
        <div className={`sgrid${paint ? " painting" : ""}`} onPointerMove={move}>
          <div className="sg-corner" />
          {ORDER.map((d) => (
            <div key={d} className={`sg-head${cells[d].size ? "" : " off"}`}>
              <b>{SHORT[d]}</b>
              <small>{cells[d].size ? `${perDay[d].starts.size} citas` : "Cerrado"}</small>
              <span className="sg-actions">
                {cells[d].size > 0 && <button title="Vaciar día" onClick={() => clearDay(d)}>✕</button>}
                {cells[d].size > 0 && <button title="Copiar este día a todos los días abiertos" onClick={() => copyDay(d, ORDER.filter((x) => x !== d && cells[x].size))}>⧉</button>}
              </span>
            </div>
          ))}
          {rows.map((m) => (
            <Row key={m} m={m} cells={cells} perDay={perDay} len={len} down={down} hover={hover} />
          ))}
        </div>
      </div>

      <div className="sg-summary">
        {ORDER.map((d) => (
          <div key={d} className="small">
            <b>{SHORT[d]}</b>{" "}
            {perDay[d].shifts.length
              ? perDay[d].shifts.map(([a, b]) => `${label(a)}–${label(b)}`).join(" y ")
              : <span className="muted">cerrado</span>}
            {perDay[d].short && <span className="warn"> · ⚠ hay un turno más corto que una cita</span>}
          </div>
        ))}
      </div>

      <Err msg={err} />
      <div className="row end">
        <span className="muted small">{total} citas posibles por semana</span>
        {saved && <span className="pos">Guardado ✓</span>}
        {dirty && <button className="ghost" onClick={() => data && (setCells(fromSchedule(data)), setLen(data.slotMinutes), setDirty(false))}>Descartar cambios</button>}
        <button className="primary" disabled={busy || !dirty} onClick={save}>Guardar horario</button>
      </div>
    </section>
  );
}

function Row({ m, cells, perDay, len, down, hover }: {
  m: number; cells: Cells; len: number; down: (e: React.PointerEvent, d: number, m: number) => void;
  perDay: Record<number, { starts: Set<number> }>; hover: { d0: number; d1: number; m0: number; m1: number } | null;
}) {
  return (
    <>
      <div className={`sg-time${m % 60 ? " half" : ""}`}>{m % 60 ? "" : label(m)}</div>
      {ORDER.map((d, i) => {
        const on = cells[d].has(m);
        const start = perDay[d]?.starts.has(m);
        // shade the cells covered by an appointment so the owner sees how the day splits
        const inAppt = on && [...(perDay[d]?.starts ?? [])].some((s) => m >= s && m < s + len);
        const sel = hover && i >= hover.d0 && i <= hover.d1 && m >= hover.m0 && m <= hover.m1;
        return (
          <div key={d} data-cell data-d={d} data-m={m}
            className={`sg-cell${on ? " on" : ""}${inAppt ? "" : on ? " spare" : ""}${start ? " start" : ""}${on && !cells[d].has(m - STEP) ? " top" : ""}${on && !cells[d].has(m + STEP) ? " bottom" : ""}${sel ? " sel" : ""}${m % 60 ? "" : " hour"}`}
            onPointerDown={(e) => down(e, d, m)}>
            {start && <span>{label(m)}</span>}
          </div>
        );
      })}
    </>
  );
}
