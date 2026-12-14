import { useState } from "react";
import { Link } from "react-router-dom";
import { api, money, STATUS_LABEL } from "../api";
import { useAuth } from "../auth";
import { Err, Modal, toast, useAction, useApi } from "./ui";
import { SlotPicker } from "./SlotPicker";

type Payment = { id: string; provider: string; method: string | null; status: string; amountCents: number; netCents: number; refundedCents: number; createdAt: string };
type B = {
  id: string; code: string; status: string; startsAt: string; totalCents: number; paidCents: number; depositCents: number;
  address: string; city: string | null; vehicle: string | null; notes: string | null; alert: string | null; rating: number | null;
  addons: { nameEs: string; priceCents: number }[];
  customer: { id: string; name: string; phone: string }; service: { nameEs: string; priceCents: number };
  assignee: { id: string; name: string } | null; payments: Payment[];
};

const METHOD: Record<string, string> = {
  card: "Tarjeta", apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link", cashapp: "Cash App", paypal: "PayPal", venmo: "Venmo",
  cash: "Efectivo", zelle: "Zelle", card_reader: "Terminal", other: "Otro",
};
const PAY_STATUS: Record<string, string> = { SUCCEEDED: "pagado", PENDING: "pendiente", FAILED: "falló", REFUNDED: "reembolsado", PARTIALLY_REFUNDED: "reembolso parcial" };
const ACTIVE = ["PENDING_PAYMENT", "CONFIRMED", "ON_THE_WAY", "IN_PROGRESS"];

/** One booking, designed for a technician's phone: one big next-step button, everything else one tap away. */
export function BookingDrawer({ id, onClose, onChange, initialView = "main" }: { id: string; onClose: () => void; onChange: () => void; initialView?: "main" | "reschedule" }) {
  const { user, can } = useAuth();
  const isTech = user?.role === "TECHNICIAN";
  const { data: b, reload } = useApi<B>(`/admin/bookings/${id}`);
  const { data: team } = useApi<{ id: string; name: string }[]>(isTech ? null : "/admin/users/team");
  const [view, setView] = useState<"main" | "pay" | "reschedule" | "cancel">(initialView);
  const [other, setOther] = useState("");
  const [menu, setMenu] = useState(false);
  const { busy, err, run } = useAction();

  if (!b) return null;
  const balance = b.totalCents - b.paidCents;
  const maps = `https://maps.google.com/?q=${encodeURIComponent(`${b.address}, ${b.city ?? ""}`)}`;
  const online = b.payments.filter((p) => ["STRIPE", "PAYPAL"].includes(p.provider) && p.status === "SUCCEEDED");
  const onlinePaid = online.reduce((s, p) => s + p.amountCents, 0);
  const refresh = () => { reload(); onChange(); };

  /** Status change with an undo toast (messages to the customer wait ~15 s, so undo cancels them). */
  const go = (status: string, text: string) => run(async () => {
    const prev = b.status;
    await api(`/admin/bookings/${b.id}`, { method: "PATCH", body: { status } });
    refresh();
    toast(text, async () => { await api(`/admin/bookings/${b.id}`, { method: "PATCH", body: { status: prev, notify: false } }); refresh(); });
  });

  const charge = (method: string, amountCents: number) => run(async () => {
    const complete = ACTIVE.includes(b.status);
    const p = await api<{ id: string }>(`/admin/bookings/${b.id}/payments`, { body: { amountCents, method, complete } });
    setView("main"); setOther(""); refresh();
    toast(`${money(amountCents)} en ${METHOD[method].toLowerCase()} registrado${complete ? " · trabajo terminado, factura en camino" : ""}`, async () => {
      await api(`/admin/bookings/${b.id}/payments/${p.id}`, { method: "DELETE" });
      if (complete) await api(`/admin/bookings/${b.id}`, { method: "PATCH", body: { status: b.status, notify: false } });
      refresh();
    });
  });

  const cancel = (refund: boolean) => run(async () => {
    await api(`/admin/bookings/${b.id}`, { method: "PATCH", body: { status: "CANCELLED" } });
    if (refund) await api(`/admin/bookings/${b.id}/refund`, { method: "POST" });
    refresh(); setView("main");
    toast(refund ? `Cita cancelada y ${money(onlinePaid)} reembolsados` : "Cita cancelada · el cliente recibe el aviso");
  });

  // the one big button for the current state
  const primary = (() => {
    switch (b.status) {
      case "PENDING_PAYMENT": return { label: "Confirmar sin depósito", act: () => go("CONFIRMED", "Cita confirmada · el cliente recibe la confirmación") };
      case "CONFIRMED": return { label: "🚐 Salir hacia allá", act: () => { window.open(maps, "_blank"); go("ON_THE_WAY", "Cliente avisado: vas en camino"); } };
      case "ON_THE_WAY": return { label: "📍 Llegué, iniciar trabajo", act: () => go("IN_PROGRESS", "Trabajo iniciado") };
      case "IN_PROGRESS": return balance > 0
        ? { label: `💵 Cobrar ${money(balance)} y terminar`, act: () => setView("pay") }
        : { label: "✓ Terminar y enviar factura", act: () => go("COMPLETED", "Trabajo terminado · factura en camino") };
      case "COMPLETED": return balance > 0 ? { label: `💵 Registrar cobro de ${money(balance)}`, act: () => setView("pay") } : null;
      default: return null;
    }
  })();

  return (
    <Modal title={`Cita ${b.code}`} onClose={onClose} side>
      <div className="bdrawer">
        {b.alert && (
          <div className="alert-box">
            <b>⚠ Requiere atención</b><p>{b.alert}</p>
            <div className="row">
              <button className="primary sm" onClick={() => setView("reschedule")}>Reprogramar</button>
              {!isTech && onlinePaid > 0 && <button className="ghost sm" disabled={busy} onClick={() => confirm(`¿Reembolsar ${money(onlinePaid)} al cliente?`) && run(async () => { await api(`/admin/bookings/${b.id}/refund`, { method: "POST" }); refresh(); toast("Reembolso enviado"); })}>Reembolsar</button>}
            </div>
          </div>
        )}

        <div className="bd-head">
          <div>
            <p className="big">{new Date(b.startsAt).toLocaleString("es-MX", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}</p>
            <span className={`tag st-${b.status}`}>{STATUS_LABEL[b.status]}</span>{b.rating && <span className="tag"> {"★".repeat(b.rating)}</span>}
          </div>
          <div className="menu-wrap">
            <button className="ghost sm" aria-label="Más acciones" onClick={() => setMenu(!menu)}>⋯</button>
            {menu && (
              <div className="menu" onClick={() => setMenu(false)}>
                {ACTIVE.includes(b.status) && <button onClick={() => setView("reschedule")}>📅 Cambiar fecha u hora</button>}
                {b.status === "PENDING_PAYMENT" && <button onClick={() => run(async () => { await api(`/admin/bookings/${b.id}/send`, { body: { template: "booking_payment_link" } }); toast("Link de pago reenviado"); })}>🔗 Reenviar link de pago</button>}
                {b.status === "COMPLETED" && <button onClick={() => run(async () => { await api(`/admin/bookings/${b.id}/send`, { body: { template: "completed_invoice" } }); toast("Factura reenviada"); })}>🧾 Reenviar factura</button>}
                {ACTIVE.includes(b.status) && <button className="danger" onClick={() => setView("cancel")}>Cancelar cita</button>}
                {["CONFIRMED", "ON_THE_WAY"].includes(b.status) && <button className="danger" onClick={() => confirm("¿Marcar que el cliente no se presentó?") && go("NO_SHOW", "Marcada como no se presentó")}>No se presentó</button>}
              </div>
            )}
          </div>
        </div>

        {/* actions first: on a phone they must be reachable without scrolling */}
        {view === "main" && primary && can("bookings.write") && (
          <button className="primary big-btn" disabled={busy} onClick={primary.act}>{primary.label}</button>
        )}

        {view === "pay" && (
          <div className="sheet">
            <div className="row between"><b>¿Cómo pagó {money(other ? Math.round(Number(other) * 100) : balance)}?</b><button className="link" onClick={() => setView("main")}>Volver</button></div>
            <div className="pay-grid">
              {(["cash", "zelle", "card_reader"] as const).map((m) => (
                <button key={m} className="pay-btn" disabled={busy} onClick={() => charge(m, other ? Math.round(Number(other) * 100) : balance)}>
                  <span>{{ cash: "💵", zelle: "📲", card_reader: "💳" }[m]}</span>{METHOD[m]}
                </button>
              ))}
            </div>
            <details><summary className="muted small">Otro monto</summary>
              <input inputMode="decimal" placeholder={(balance / 100).toFixed(2)} value={other} onChange={(e) => setOther(e.target.value)} />
            </details>
          </div>
        )}

        {view === "reschedule" && (
          <div className="sheet">
            <div className="row between"><b>Nueva fecha y hora</b><button className="link" onClick={() => setView("main")}>Volver</button></div>
            <SlotPicker ignore={b.id} onPick={(date, time) => run(async () => {
              await api(`/admin/bookings/${b.id}/reschedule`, { body: { date, time } });
              setView("main"); refresh(); toast("Cita reprogramada · el cliente recibe la nueva fecha por WhatsApp");
            })} />
          </div>
        )}

        {view === "cancel" && (
          <div className="sheet">
            <b>¿Cancelar la cita de {b.customer.name}?</b>
            <p className="muted small">El cliente recibe un aviso por WhatsApp.</p>
            <div className="stack">
              {onlinePaid > 0 && !isTech && <button className="primary" disabled={busy} onClick={() => cancel(true)}>Cancelar y reembolsar {money(onlinePaid)}</button>}
              <button className={onlinePaid > 0 && !isTech ? "ghost" : "primary"} disabled={busy} onClick={() => cancel(false)}>{onlinePaid > 0 ? "Cancelar sin reembolso" : "Sí, cancelar"}</button>
              <button className="link" onClick={() => setView("main")}>No, volver</button>
            </div>
          </div>
        )}
        <Err msg={err} />

        <dl>
          <dt>Cliente</dt><dd>{b.customer.name} · <a href={`tel:${b.customer.phone}`}>{b.customer.phone}</a></dd>
          <dt>Servicio</dt><dd>{b.service.nameEs}{b.addons.map((a) => ` + ${a.nameEs}`)}{b.vehicle ? ` · ${b.vehicle}` : ""}</dd>
          <dt>Dirección</dt><dd><a target="_blank" rel="noreferrer" href={maps}>{b.address}{b.city ? `, ${b.city}` : ""} ↗</a></dd>
          {b.notes && <><dt>Notas</dt><dd>{b.notes}</dd></>}
          <dt>Cobro</dt><dd>Total {money(b.totalCents)} · pagado {money(b.paidCents)} · <b className={balance > 0 ? "" : "pos"}>{balance > 0 ? `falta ${money(balance)}` : "pagado completo"}</b></dd>
        </dl>

        {!isTech && can("bookings.write") && (
          <label className="inline-field">Técnico
            <select value={b.assignee?.id ?? ""} onChange={(e) => run(async () => { await api(`/admin/bookings/${b.id}`, { method: "PATCH", body: { assigneeId: e.target.value || null, notify: false } }); refresh(); })}>
              <option value="">— Sin asignar —</option>
              {team?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}

        {b.payments.length > 0 && (
          <details className="payments">
            <summary className="muted small">Pagos ({b.payments.length})</summary>
            {b.payments.map((p) => (
              <div key={p.id} className="row between small pay-row">
                <span>{METHOD[p.method ?? "other"] ?? p.method} · {PAY_STATUS[p.status] ?? p.status}</span>
                <span>{money(p.amountCents)}{p.provider !== "CASH" && <span className="muted"> (neto {money(p.netCents)})</span>}
                  {p.provider === "CASH" && Date.now() - new Date(p.createdAt).getTime() < 86400_000 && (
                    <button className="link danger" onClick={() => confirm("¿Borrar este cobro?") && run(async () => { await api(`/admin/bookings/${b.id}/payments/${p.id}`, { method: "DELETE" }); refresh(); })}> borrar</button>
                  )}
                </span>
              </div>
            ))}
          </details>
        )}

        <div className="row">
          <Link className="btn ghost sm" to={`/inbox?customer=${b.customer.id}`}>💬 Abrir chat</Link>
          <a className="btn ghost sm" href={`tel:${b.customer.phone}`}>📞 Llamar</a>
        </div>
      </div>
    </Modal>
  );
}
