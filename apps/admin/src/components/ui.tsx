import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "../api";

/** Fetch helper with reload + error state. */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { setData(await api<T>(path)); setError(null); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Re-run a callback when a live event of one of these types arrives. */
export function useLive(types: string[], fn: (e: { type: string; data: any }) => void) {
  useEffect(() => {
    const h = (ev: Event) => { const d = (ev as CustomEvent).detail; if (types.includes(d.type)) fn(d); };
    window.addEventListener("lum:event", h);
    return () => window.removeEventListener("lum:event", h);
  });
}

/** App-wide toast; pass `undo` to offer a "Deshacer" button for a few seconds. */
export const toast = (text: string, undo?: () => Promise<unknown> | void) =>
  window.dispatchEvent(new CustomEvent("lum:toast", { detail: { text, undo } }));

export function Modal({ title, onClose, children, wide, side }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className={`overlay${side ? " side-overlay" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? " wide" : ""}${side ? " side-panel" : ""}`} role="dialog" aria-label={title}>
        <header><h3>{title}</h3><button className="ghost sm" onClick={onClose} aria-label="Cerrar">✕</button></header>
        {children}
      </div>
    </div>
  );
}

export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="page-head"><h1>{title}</h1><div className="row">{children}</div></div>
);

export const Err = ({ msg }: { msg: string | null }) => (msg ? <p className="err">{msg}</p> : null);

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>) => {
    setBusy(true); setErr(null);
    try { return await fn(); } catch (e) { setErr((e as Error).message); return undefined; } finally { setBusy(false); }
  };
  return { busy, err, run, setErr };
}
