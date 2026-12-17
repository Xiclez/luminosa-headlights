import { useMemo, useState } from "react";
import { money, STATUS_LABEL } from "../api";
import { PageHead, useApi, useLive, Err } from "../components/ui";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";

type Summary = {
  gross: number; processingFees: number; platformFees: number; refunds: number; net: number; payments: number; averageTicket: number;
  byProvider: { provider: string; gross: number; fees: number; net: number; count: number }[];
  byMethod: { method: string; gross: number; count: number }[];
  daily: { day: string; gross: number; fees: number; net: number }[];
  bookingsByStatus: { status: string; count: number; value: number }[];
  pipeline: { count: number; outstanding: number };
};

const RANGES = { "7d": 7, "30d": 30, "90d": 90, "12m": 365 } as const;
const METHOD: Record<string, string> = {
  card: "Tarjeta", apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link", cashapp: "Cash App Pay",
  paypal: "PayPal", venmo: "Venmo", cash: "Efectivo", zelle: "Zelle", card_reader: "Terminal", other: "Otro",
};

export default function Dashboard() {
  const [range, setRange] = useState<keyof typeof RANGES>("30d");
  const { from, to } = useMemo(() => {
    const to = new Date(); to.setHours(24, 0, 0, 0);
    const from = new Date(to); from.setDate(from.getDate() - RANGES[range]);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [range]);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data: s, error, reload } = useApi<Summary>(`/admin/finance/summary?from=${from}&to=${to}&tz=${tz}`);
  useLive(["payment", "booking"], reload);

  const fees = (s?.processingFees ?? 0) + (s?.platformFees ?? 0);
  const feePct = s?.gross ? ((fees / s.gross) * 100).toFixed(1) : "0";

  return (
    <>
      <PageHead title="Ventas">
        <div className="seg">{(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((r) =>
          <button key={r} className={r === range ? "on" : ""} onClick={() => setRange(r)}>{r}</button>)}
        </div>
      </PageHead>
      <Err msg={error} />
      <SetupChecklist />
      <div className="kpis">
        <Kpi label="Ingresos brutos" value={money(s?.gross)} sub={`${s?.payments ?? 0} pagos`} />
        <Kpi label="Comisiones" value={money(fees)} sub={`${feePct}% · Stripe/PayPal${s?.platformFees ? " + plataforma" : ""}`} tone="neg" />
        <Kpi label="Ingresos netos" value={money(s?.net)} sub={s?.refunds ? `Reembolsos ${money(s.refunds)}` : "Lo que llega a tu banco"} tone="pos" />
        <Kpi label="Por cobrar en sitio" value={money(s?.pipeline.outstanding)} sub={`${s?.pipeline.count ?? 0} citas próximas`} />
      </div>

      <div className="grid-2">
        <section className="card">
          <h3>Bruto vs neto por día</h3>
          <Bars data={s?.daily ?? []} />
        </section>
        <section className="card">
          <h3>Por método de pago</h3>
          <Breakdown rows={(s?.byMethod ?? []).map((m) => ({ label: METHOD[m.method] ?? m.method, value: m.gross, note: `${m.count}` }))} />
          <h3 style={{ marginTop: 20 }}>Por procesador</h3>
          <table className="tbl compact">
            <thead><tr><th>Procesador</th><th>Bruto</th><th>Comisión</th><th>Neto</th></tr></thead>
            <tbody>{(s?.byProvider ?? []).map((p) => (
              <tr key={p.provider}><td>{p.provider === "CASH" ? "En sitio" : p.provider}</td><td>{money(p.gross)}</td><td className="neg">−{money(p.fees)}</td><td>{money(p.net)}</td></tr>
            ))}</tbody>
          </table>
        </section>
      </div>

      <section className="card">
        <h3>Citas en el periodo</h3>
        <div className="chips">
          {(s?.bookingsByStatus ?? []).map((b) => (
            <span key={b.status} className={`chip st-${b.status}`}>{STATUS_LABEL[b.status]} <b>{b.count}</b> · {money(b.value)}</span>
          ))}
          {!!s?.averageTicket && <span className="chip">Ticket promedio <b>{money(s.averageTicket)}</b></span>}
        </div>
      </section>
    </>
  );
}

const Kpi = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "pos" | "neg" }) => (
  <div className={`kpi ${tone ?? ""}`}><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>
);

function Bars({ data }: { data: { day: string; gross: number; net: number }[] }) {
  if (!data.length) return <p className="muted empty">Aún no hay pagos en este periodo.</p>;
  const max = Math.max(...data.map((d) => d.gross), 1);
  return (
    <div className="bars" role="img" aria-label="Ingresos brutos y netos por día">
      {data.map((d) => (
        <div key={d.day} className="bar" title={`${d.day}\nBruto ${money(d.gross)}\nNeto ${money(d.net)}`}>
          <div className="g" style={{ height: `${(d.gross / max) * 100}%` }}><div className="n" style={{ height: `${(d.net / Math.max(d.gross, 1)) * 100}%` }} /></div>
          <small>{Number(d.day.slice(8))}</small>
        </div>
      ))}
      <div className="legend"><span><i className="g" />Bruto</span><span><i className="n" />Neto</span></div>
    </div>
  );
}

function Breakdown({ rows }: { rows: { label: string; value: number; note: string }[] }) {
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  if (!rows.length) return <p className="muted empty">Sin datos.</p>;
  return (
    <div className="breakdown">
      {rows.sort((a, b) => b.value - a.value).map((r) => (
        <div key={r.label}>
          <div className="row between"><span>{r.label} <small className="muted">×{r.note}</small></span><b>{money(r.value)}</b></div>
          <div className="meter"><i style={{ width: `${(r.value / total) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

/** First-run guide: what's still missing before the business can take bookings smoothly. Hides itself when done. */
function SetupChecklist() {
  const { user, can } = useAuth();
  const owner = can("integrations.manage") && can("settings.manage");
  const { data: integ } = useApi<any>(owner ? "/admin/integrations" : null);
  const { data: settings } = useApi<any>(owner ? "/admin/settings" : null);
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem("lum_setup_hidden") === "1"; } catch { return false; } });
  if (!owner || !integ || !settings || hidden) return null;
  const items = [
    { done: integ.gmail.state === "connected", label: "Conectar el Gmail del negocio", hint: "Para confirmaciones, recordatorios y recibos por correo", to: "/settings/connections" },
    { done: integ.stripe.status === "active", label: "Activar pagos con tarjeta (Stripe)", hint: "Tarjeta, Apple Pay, Google Pay y Cash App", to: "/settings/connections" },
    { done: !!settings.settings.reviewUrl, label: "Agregar tu link de reseñas de Google", hint: "Se envía a los clientes contentos", to: "/settings/business" },
    { done: !!user?.mfaEnabled, label: "Activar la verificación en dos pasos", hint: "Protege tu cuenta y tus ingresos", to: "/settings/account" },
  ];
  const left = items.filter((i) => !i.done).length;
  if (!left) return null;
  return (
    <section className="card setup">
      <div className="row between">
        <h3>Termina de configurar tu negocio · {items.length - left}/{items.length}</h3>
        <button className="link small" onClick={() => { setHidden(true); try { localStorage.setItem("lum_setup_hidden", "1"); } catch {} }}>Ocultar</button>
      </div>
      <div className="meter"><i style={{ width: `${((items.length - left) / items.length) * 100}%` }} /></div>
      <div className="setup-list">
        {items.map((i) => (
          <Link key={i.label} to={i.to} className={`setup-item${i.done ? " done" : ""}`}>
            <span className="tick">{i.done ? "✓" : ""}</span>
            <span><b>{i.label}</b><small>{i.hint}</small></span>
            {!i.done && <span className="go">→</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}
