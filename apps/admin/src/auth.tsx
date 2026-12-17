import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, idleFor, idleLimit, markActive, refresh, setToken, subscribeUser, tokenExpiresIn, tryRestoreSession, type User } from "./api";

type Ctx = {
  user: User | null;
  ready: boolean;
  /** true when the last session ended because of inactivity (the login screen explains why) */
  expired: boolean;
  can: (perm: string) => boolean;
  login: (email: string, password: string) => Promise<{ mfaToken?: string }>;
  verifyMfa: (mfaToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null!);
export const useAuth = () => useContext(AuthCtx);

const WARN_MS = 60_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const [warn, setWarn] = useState(0); // seconds left before the idle logout, 0 = no warning

  useEffect(() => {
    subscribeUser(setUser);
    tryRestoreSession().finally(() => setReady(true));
  }, []);

  const end = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setUser(null);
    setWarn(0);
  };

  // Session watch: keep the 10-minute token fresh while the user works, warn a minute before the
  // inactivity limit and sign out when it's reached.
  useEffect(() => {
    if (!user) return;
    let busy = false;
    const id = setInterval(async () => {
      if (busy) return;
      const idle = idleFor(), limit = idleLimit();
      if (idle >= limit) { busy = true; setExpired(true); await end(); return; }
      setWarn(idle >= limit - WARN_MS ? Math.ceil((limit - idle) / 1000) : 0);
      if (tokenExpiresIn() < 120_000) {
        busy = true;
        if (!(await refresh())) { setExpired(true); await end(); }
        busy = false;
      }
    }, 1000);
    return () => clearInterval(id);
  }, [user]);

  const accept = (d: { accessToken: string; idleMinutes?: number; user: User }) => {
    markActive();
    setToken(d.accessToken, d.idleMinutes);
    setExpired(false);
    setUser(d.user);
  };

  const value: Ctx = {
    user, ready, expired,
    can: (p) => !!user?.permissions.includes(p),
    async login(email, password) {
      const d = await api("/auth/login", { body: { email, password } });
      if (d.mfaRequired) return { mfaToken: d.mfaToken };
      accept(d);
      return {};
    },
    async verifyMfa(mfaToken, code) { accept(await api("/auth/mfa/verify", { body: { mfaToken, code } })); },
    async logout() { setExpired(false); await end(); },
    async reload() { setUser(await api("/auth/me")); },
  };
  return (
    <AuthCtx.Provider value={value}>
      {children}
      {user && warn > 0 && (
        <div className="toast idle-warn" role="alertdialog" aria-live="assertive">
          <span>Por inactividad, tu sesión se cerrará en <b>{warn}s</b>.</span>
          <button className="primary" onClick={() => { markActive(); setWarn(0); }}>Seguir conectado</button>
        </div>
      )}
    </AuthCtx.Provider>
  );
}
