import { useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { Err, Modal, PageHead, toast, useAction, useApi } from "../components/ui";

type U = {
  id: string; email: string; name: string; role: string; permissions: string[]; revoked: string[]; effective: string[];
  active: boolean; mfaEnabled: boolean; mustChangePassword: boolean; lastLoginAt: string | null;
};
type Meta = { roles: string[]; permissions: string[]; roleDefaults: Record<string, string[]> };

export const ROLE_LABEL: Record<string, string> = { OWNER: "Dueño", ADMIN: "Administrador", MANAGER: "Gerente", AGENT: "Agente / ventas", TECHNICIAN: "Técnico" };
const ROLE_HINT: Record<string, string> = {
  TECHNICIAN: "Ve solo sus citas, las marca en camino / terminadas y cobra en sitio.",
  AGENT: "Atiende chats y agenda citas. No ve ingresos ni ajustes.",
  MANAGER: "Todo el día a día: agenda, chats, clientes, campañas e ingresos.",
  ADMIN: "Todo, excepto conectar WhatsApp y pagos.",
};
export const PERM_LABEL: Record<string, string> = {
  "dashboard.view": "Ver ventas", "bookings.read": "Ver agenda", "bookings.write": "Editar citas", "customers.read": "Ver clientes",
  "customers.write": "Editar clientes", "chat.read": "Leer chats", "chat.send": "Responder chats", "campaigns.manage": "Campañas",
  "finance.read": "Ver ingresos", "settings.manage": "Ajustes del negocio", "integrations.manage": "Conexiones (correo, WhatsApp, pagos)", "users.manage": "Usuarios", "media.manage": "Fotos y videos del sitio",
};

export default function Team() {
  const { user } = useAuth();
  const { data, error, reload } = useApi<U[]>("/admin/users");
  const { data: meta } = useApi<Meta>("/admin/users/meta");
  const [edit, setEdit] = useState<U | "new" | null>(null);
  const [issued, setIssued] = useState<{ name: string; email: string; password: string } | null>(null);

  return (
    <>
      <PageHead title="Equipo"><button className="primary" onClick={() => setEdit("new")}>+ Agregar persona</button></PageHead>
      <Err msg={error} />
      <div className="card flush">
        <table className="tbl">
          <thead><tr><th>Persona</th><th>Rol</th><th className="hide-sm">MFA</th><th className="hide-sm">Último acceso</th><th /></tr></thead>
          <tbody>{data?.map((u) => (
            <tr key={u.id} className={u.active ? "" : "dim"}>
              <td><b>{u.name}</b><small className="muted block">{u.email}</small></td>
              <td>{ROLE_LABEL[u.role] ?? u.role}{(u.permissions.length > 0 || u.revoked.length > 0) && <small className="muted"> · personalizado</small>}{!u.active && <small className="muted"> · desactivado</small>}</td>
              <td className="hide-sm">{u.mfaEnabled ? "✓" : <span className="muted">—</span>}</td>
              <td className="hide-sm">{u.mustChangePassword ? <span className="muted">Aún no entra</span> : u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "Nunca"}</td>
              <td>{u.id !== user?.id && u.role !== "OWNER" && <button className="ghost sm" onClick={() => setEdit(u)}>Editar</button>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {edit && meta && <UserForm u={edit === "new" ? null : edit} meta={meta} onClose={() => setEdit(null)}
        onSaved={(tmp) => { setEdit(null); reload(); if (tmp) setIssued(tmp); }} />}
      {issued && <TempPassword {...issued} onClose={() => setIssued(null)} />}
    </>
  );
}

function TempPassword({ name, email, password, onClose }: { name: string; email: string; password: string; onClose: () => void }) {
  const text = `Hola ${name.split(" ")[0]}, ya tienes acceso al panel: ${location.origin}/admin\nCorreo: ${email}\nContraseña temporal: ${password}\n(Te pedirá cambiarla al entrar.)`;
  return (
    <Modal title="Acceso listo" onClose={onClose}>
      <div className="form">
        <p>Comparte estos datos con <b>{name}</b>. La contraseña solo se muestra esta vez y se le pedirá cambiarla al entrar.</p>
        <pre className="codes one">{text}</pre>
        <div className="row end">
          <button className="ghost" onClick={() => { navigator.clipboard?.writeText(text); toast("Copiado"); }}>Copiar mensaje</button>
          <button className="primary" onClick={onClose}>Listo</button>
        </div>
      </div>
    </Modal>
  );
}

function UserForm({ u, meta, onClose, onSaved }: { u: U | null; meta: Meta; onClose: () => void; onSaved: (issued?: { name: string; email: string; password: string }) => void }) {
  const [f, setF] = useState({ name: u?.name ?? "", email: u?.email ?? "", role: u?.role ?? "TECHNICIAN", active: u?.active ?? true });
  const [extra, setExtra] = useState<string[]>(u?.permissions ?? []);
  const [revoked, setRevoked] = useState<string[]>(u?.revoked ?? []);
  const { busy, err, run } = useAction();
  const defaults = meta.roleDefaults[f.role] ?? [];
  const has = (p: string) => (defaults.includes(p) && !revoked.includes(p)) || extra.includes(p);
  const toggle = (p: string) => {
    if (defaults.includes(p)) setRevoked((r) => r.includes(p) ? r.filter((x) => x !== p) : [...r, p]);
    else setExtra((x) => x.includes(p) ? x.filter((y) => y !== p) : [...x, p]);
  };
  const custom = extra.length > 0 || revoked.length > 0;
  const save = () => run(async () => {
    const body = { name: f.name, email: f.email, role: f.role, permissions: extra.filter((p) => !defaults.includes(p)), revoked: revoked.filter((p) => defaults.includes(p)) };
    if (u) { await api(`/admin/users/${u.id}`, { method: "PATCH", body: { ...body, active: f.active } }); onSaved(); }
    else { const r = await api<{ tempPassword: string }>("/admin/users", { body }); onSaved({ name: f.name, email: f.email, password: r.tempPassword }); }
  });

  return (
    <Modal title={u ? `Editar a ${u.name}` : "Agregar persona"} onClose={onClose} wide>
      <div className="form">
        <div className="row two-col">
          <label>Nombre<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus={!u} /></label>
          <label>Correo<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        </div>
        <span className="lbl">Rol</span>
        <div className="role-cards">
          {["TECHNICIAN", "AGENT", "MANAGER", "ADMIN"].filter((r) => meta.roles.includes(r)).map((r) => (
            <button key={r} className={`preset${f.role === r ? " on" : ""}`} onClick={() => { setF({ ...f, role: r }); setExtra([]); setRevoked([]); }}>
              <b>{ROLE_LABEL[r]}</b><small>{ROLE_HINT[r]}</small>
            </button>
          ))}
        </div>
        <details open={custom}>
          <summary className="muted small">Personalizar permisos{custom ? " (personalizado)" : ""}</summary>
          <div className="perm-grid" style={{ marginTop: 8 }}>
            {meta.permissions.map((p) => (
              <label key={p} className="check"><input type="checkbox" checked={has(p)} onChange={() => toggle(p)} /> {PERM_LABEL[p] ?? p}</label>
            ))}
          </div>
        </details>
        {u && (
          <div className="row">
            <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Cuenta activa</label>
            <button className="ghost sm" disabled={busy} onClick={() => confirm(`¿Generar una contraseña temporal nueva para ${u.name}?`) && run(async () => {
              const r = await api<{ tempPassword: string }>(`/admin/users/${u.id}`, { method: "PATCH", body: { resetPassword: true } });
              onSaved({ name: u.name, email: u.email, password: r.tempPassword });
            })}>Nueva contraseña temporal</button>
            {u.mfaEnabled && <button className="ghost sm" disabled={busy} onClick={() => confirm("¿Restablecer MFA? Tendrá que volver a configurarlo.") && run(async () => { await api(`/admin/users/${u.id}`, { method: "PATCH", body: { resetMfa: true } }); onSaved(); })}>Restablecer MFA</button>}
          </div>
        )}
        {!u && <p className="muted small">Se genera una contraseña temporal para compartirle; se le pide cambiarla al entrar.</p>}
        <Err msg={err} />
        <div className="row end"><button className="primary" disabled={busy || !f.name || !f.email} onClick={save}>{u ? "Guardar" : "Agregar"}</button></div>
      </div>
    </Modal>
  );
}
