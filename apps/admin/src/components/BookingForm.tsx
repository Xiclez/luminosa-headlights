import { useEffect, useState } from "react";
import { api, money } from "../api";
import { useAuth } from "../auth";
import { Err, Modal, toast, useAction, useApi } from "./ui";
import { SlotPicker } from "./SlotPicker";

type Svc = { key: string; nameEs: string; priceCents: number; isAddon: boolean };
type Cfg = { services: Svc[]; cities: string[]; depositCents: number };
export type Prefill = { customerId?: string; name?: string; phone?: string; address?: string; city?: string; vehicle?: string };

const label = (hm: string) => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

/**
 * Staff booking in one panel: customer → vehicle → day/time → address → send deposit link or confirm.
 * Used from the Agenda, the WhatsApp inbox and the customer profile.
 */
export function BookingForm({ prefill, onClose, onDone }: { prefill?: Prefill; onClose: () => void; onDone?: () => void }) {
  const { can } = useAuth();
  const { data: cfg } = useApi<Cfg>("/public/config");
  const { data: team } = useApi<{ id: string; name: string; role: string }[]>("/admin/users/team");
  const [customer, setCustomer] = useState<{ id?: string; name: string; phone: string }>({ id: prefill?.customerId, name: prefill?.name ?? "", phone: prefill?.phone ?? "" });
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; phone: string }[]>([]);
  const [svc, setSvc] = useState<string | null>(null);
  const [addons, setAddons] = useState<string[]>([]);
  const [slot, setSlot] = useState<{ date: string; time: string } | null>(null);
  const [f, setF] = useState({ address: prefill?.address ?? "", city: prefill?.city ?? "", vehicle: prefill?.vehicle ?? "", notes: "", assigneeId: "" });
  const { busy, err, run } = useAction();

  useEffect(() => { if (cfg && !f.city) setF((x) => ({ ...x, city: cfg.cities[0] ?? "" })); }, [cfg]);
  useEffect(() => {
    if (customer.id || search.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => api<{ items: { id: string; name: string; phone: string }[] }>(`/admin/customers?take=6&search=${encodeURIComponent(search)}`).then((r) => setFound(r.items)), 250);
    return () => clearTimeout(t);
  }, [search, customer.id]);

  const main = cfg?.services.filter((s) => !s.isAddon) ?? [];
  const extras = cfg?.services.filter((s) => s.isAddon) ?? [];
  const total = (main.find((s) => s.key === svc)?.priceCents ?? 0) + extras.filter((s) => addons.includes(s.key)).reduce((t, s) => t + s.priceCents, 0);
  const ready = !!(svc && slot && f.address.trim().length >= 3 && (customer.id || (customer.name.trim() && customer.phone.trim())));

  const submit = (mode: "link" | "confirm") => run(async () => {
    const b = await api<{ code: string }>("/admin/bookings", {
      body: {
        ...(customer.id ? { customerId: customer.id } : { name: customer.name, phone: customer.phone }),
        service: svc, addons, date: slot!.date, time: slot!.time, address: f.address, city: f.city || undefined,
        vehicle: f.vehicle || undefined, notes: f.notes || undefined, assigneeId: f.assigneeId || null, mode,
      },
    });
    toast(mode === "link" ? `Cita ${b.code} apartada · link de depósito enviado por WhatsApp` : `Cita ${b.code} confirmada · el cliente recibe la confirmación`);
    onDone?.(); onClose();
  });

  return (
    <Modal title="Nueva cita" onClose={onClose} side>
      <div className="bform">
        <section>
          <span className="lbl">Cliente</span>
          {customer.id || prefill?.name ? (
            <div className="row between picked"><span><b>{customer.name}</b> <span className="muted">{customer.phone}</span></span>
              {!prefill?.customerId && <button className="link" onClick={() => setCustomer({ name: "", phone: "" })}>Cambiar</button>}</div>
          ) : (
            <>
              <input placeholder="Buscar cliente por nombre o teléfono…" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
              {found.map((c) => <button key={c.id} className="found" onClick={() => { setCustomer(c); setSearch(""); }}><b>{c.name}</b> <span className="muted">{c.phone}</span></button>)}
              {search.trim().length >= 2 && (
                <div className="row two-col">
                  <label>Nombre (cliente nuevo)<input value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} /></label>
                  <label>Teléfono<input inputMode="tel" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} placeholder="(432) 555-0123" /></label>
                </div>
              )}
            </>
          )}
        </section>

        <section>
          <span className="lbl">Vehículo</span>
          <div className="chips">
            {main.map((s) => <button key={s.key} className={`chip pick${svc === s.key ? " on" : ""}`} onClick={() => setSvc(s.key)}>{s.nameEs} · {money(s.priceCents)}</button>)}
            {extras.map((s) => (
              <button key={s.key} className={`chip pick${addons.includes(s.key) ? " on" : ""}`} onClick={() => setAddons((a) => a.includes(s.key) ? a.filter((x) => x !== s.key) : [...a, s.key])}>
                {addons.includes(s.key) ? "✓ " : "+ "}{s.nameEs} {money(s.priceCents)}
              </button>
            ))}
          </div>
          <input placeholder="Año, marca y modelo (opcional) — ej. 2017 Ford F-150" value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })} />
        </section>

        <section>
          <span className="lbl">Día y hora {slot && <b className="pos"> · {new Date(`${slot.date}T12:00`).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })} {label(slot.time)}</b>}</span>
          <SlotPicker value={slot} onPick={(date, time) => setSlot({ date, time })} />
        </section>

        <section className="row two-col">
          <label>Dirección<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="123 Main St" /></label>
          <label>Ciudad<select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>{cfg?.cities.map((c) => <option key={c}>{c}</option>)}</select></label>
        </section>

        <details>
          <summary className="muted small">Notas y técnico (opcional)</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <textarea rows={2} placeholder="Código de portón, estacionamiento…" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            <select value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })}>
              <option value="">Sin asignar</option>
              {team?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        </details>

        <Err msg={err} />
        <div className="bform-foot">
          <span className="muted small">{total ? <>Total <b>{money(total)}</b> · depósito {money(Math.min(cfg?.depositCents ?? 0, total))}</> : "Elige vehículo, día y hora"}</span>
          <div className="row">
            {can("bookings.write") && <button className="ghost" disabled={busy || !ready} onClick={() => submit("confirm")}>Confirmar sin depósito</button>}
            <button className="primary" disabled={busy || !ready} onClick={() => submit("link")}>Enviar link de depósito</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
