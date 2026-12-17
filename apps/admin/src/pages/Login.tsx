import { useState, type FormEvent } from "react";
import { useAuth } from "../auth";
import { Err, useAction } from "../components/ui";
import { api } from "../api";

export default function Login() {
  const { login, verifyMfa, expired } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const { busy, err, run } = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (mfaToken) return verifyMfa(mfaToken, code);
      const r = await login(email, password);
      if (r.mfaToken) setMfaToken(r.mfaToken);
    });
  };

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <img className="login-logo" src="/assets/logo-256.png" alt="Luminosa Headlight Restoration" width="120" height="120" />
        <div className="brand big center">Panel administrativo</div>
        {expired && !mfaToken && <p className="alert-box">Tu sesión se cerró tras 10 minutos sin actividad. Vuelve a entrar.</p>}
        {!mfaToken ? (
          <>
            <label>Correo<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
            <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          </>
        ) : (
          <>
            <p className="muted">{useRecovery ? "Escribe uno de tus códigos de recuperación." : "Abre Google Authenticator o Microsoft Authenticator y escribe el código de 6 dígitos."}</p>
            <label>{useRecovery ? "Código de recuperación" : "Código"}
              <input inputMode={useRecovery ? "text" : "numeric"} autoComplete="one-time-code" maxLength={useRecovery ? 12 : 6}
                value={code} onChange={(e) => setCode(e.target.value)} required autoFocus className="code" />
            </label>
            <button type="button" className="link" onClick={() => { setUseRecovery(!useRecovery); setCode(""); }}>
              {useRecovery ? "Usar app autenticadora" : "¿Perdiste tu teléfono? Usa un código de recuperación"}
            </button>
          </>
        )}
        <Err msg={err} />
        <button className="primary" disabled={busy}>{busy ? "…" : mfaToken ? "Verificar" : "Entrar"}</button>
        {mfaToken && <button type="button" className="link" onClick={() => { setMfaToken(null); setCode(""); }}>← Volver</button>}
      </form>
    </div>
  );
}

/** First login with a temporary password: choose your own before using the panel. */
export function ForceChangePassword() {
  const { user, reload, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const { busy, err, run, setErr } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (next !== again) return setErr("Las contraseñas no coinciden");
    run(async () => { await api("/auth/password", { body: { current, next } }); await reload(); });
  };
  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <img className="login-logo" src="/assets/logo-256.png" alt="" width="120" height="120" />
        <div className="brand big center">Hola {user?.name.split(" ")[0]} 👋</div>
        <p className="muted">Antes de empezar, elige tu propia contraseña (mínimo 10 caracteres).</p>
        <label>Contraseña temporal<input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus /></label>
        <label>Nueva contraseña<input type="password" autoComplete="new-password" minLength={10} value={next} onChange={(e) => setNext(e.target.value)} required /></label>
        <label>Repite la nueva contraseña<input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required /></label>
        <Err msg={err} />
        <button className="primary" disabled={busy || next.length < 10}>Guardar y entrar</button>
        <button type="button" className="link" onClick={logout}>Salir</button>
      </form>
    </div>
  );
}
