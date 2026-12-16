import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth";
import { subscribeEvents } from "../api";

const NAV = [
  { to: "dashboard", label: "Ventas", icon: "▤", perm: "dashboard.view" },
  { to: "agenda", label: "Agenda", icon: "◷", perm: "bookings.read" },
  { to: "inbox", label: "Chats", icon: "✉", perm: "chat.read" },
  { to: "customers", label: "Clientes", icon: "☺", perm: "customers.read" },
  { to: "campaigns", label: "Campañas", icon: "➚", perm: "campaigns.manage" },
  { to: "media", label: "Galería", icon: "▣", perm: "media.manage" },
  { to: "team", label: "Equipo", icon: "⚑", perm: "users.manage" },
  { to: "settings", label: "Ajustes", icon: "⚙", perm: null },
];

export default function Layout() {
  const { user, can, logout } = useAuth();
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState<{ text: string; undo?: () => unknown } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => subscribeEvents((e) => {
    window.dispatchEvent(new CustomEvent("lum:event", { detail: e }));
    if (e.type === "message" && e.data.message?.direction === "in" && !location.pathname.includes("/inbox")) {
      setUnread((n) => n + 1);
      setToast({ text: `Nuevo mensaje de ${e.data.customer?.name ?? "cliente"}` });
    }
    if (e.type === "booking" && e.data.isNew) setToast({ text: "Nueva cita confirmada y pagada 🎉" });
    if (e.type === "alert") setToast({ text: `⚠ ${e.data.message}` });
  }), []);
  useEffect(() => {
    const h = (ev: Event) => setToast((ev as CustomEvent).detail);
    window.addEventListener("lum:toast", h);
    return () => window.removeEventListener("lum:toast", h);
  }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), toast.undo ? 12000 : 5000); return () => clearTimeout(t); } }, [toast]);

  return (
    <div className={`shell${open ? " nav-open" : ""}`}>
      <aside className="side">
        <div className="brand"><img className="logo" src="/assets/logo-128.png" alt="" width="34" height="34" />{user?.tenant?.name ?? "Plataforma"}</div>
        <nav onClick={() => setOpen(false)}>
          {NAV.filter((n) => !n.perm || can(n.perm)).map((n) => (
            <NavLink key={n.to} to={n.to} onClick={() => n.to === "inbox" && setUnread(0)}>
              <i>{n.icon}</i>{n.label}
              {n.to === "inbox" && unread > 0 && <b className="badge">{unread}</b>}
            </NavLink>
          ))}
        </nav>
        <div className="me">
          <div><b>{user?.name}</b><small>{user?.role}{user?.mfaEnabled ? " · MFA ✓" : ""}</small></div>
          <button className="ghost sm" onClick={logout}>Salir</button>
        </div>
      </aside>
      <button className="burger" onClick={() => setOpen(!open)} aria-label="Menú">☰</button>
      <main className="main"><Outlet /></main>
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button className="ghost sm" onClick={async () => { const u = toast.undo!; setToast(null); await u(); }}>Deshacer</button>}
        </div>
      )}
    </div>
  );
}
