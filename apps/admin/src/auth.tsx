import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, setToken, subscribeUser, tryRestoreSession, type User } from "./api";

type Ctx = {
  user: User | null;
  ready: boolean;
  can: (perm: string) => boolean;
  login: (email: string, password: string) => Promise<{ mfaToken?: string }>;
  verifyMfa: (mfaToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null!);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    subscribeUser(setUser);
    tryRestoreSession().finally(() => setReady(true));
  }, []);

  const accept = (d: { accessToken: string; user: User }) => { setToken(d.accessToken); setUser(d.user); };

  const value: Ctx = {
    user, ready,
    can: (p) => !!user?.permissions.includes(p),
    async login(email, password) {
      const d = await api("/auth/login", { body: { email, password } });
      if (d.mfaRequired) return { mfaToken: d.mfaToken };
      accept(d);
      return {};
    },
    async verifyMfa(mfaToken, code) { accept(await api("/auth/mfa/verify", { body: { mfaToken, code } })); },
    async logout() { await api("/auth/logout", { method: "POST" }).catch(() => {}); setToken(null); setUser(null); },
    async reload() { setUser(await api("/auth/me")); },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
