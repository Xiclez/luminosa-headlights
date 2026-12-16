import type { Role } from "../generated/prisma/client.ts";

export const PERMISSIONS = [
  "dashboard.view",
  "bookings.read",
  "bookings.write",
  "customers.read",
  "customers.write",
  "chat.read",
  "chat.send",
  "campaigns.manage",
  "finance.read",
  "settings.manage",
  "integrations.manage",
  "users.manage",
  "media.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS];

export const ROLE_DEFAULTS: Record<Role, Permission[]> = {
  SUPERADMIN: ALL,
  OWNER: ALL,
  ADMIN: ALL.filter((p) => p !== "integrations.manage"),
  MANAGER: ["dashboard.view", "bookings.read", "bookings.write", "customers.read", "customers.write", "chat.read", "chat.send", "campaigns.manage", "finance.read", "media.manage"],
  AGENT: ["dashboard.view", "bookings.read", "bookings.write", "customers.read", "chat.read", "chat.send"],
  // bookings.write is scoped server-side to their own jobs (status, on-site payment); no reassign/refund/create
  TECHNICIAN: ["bookings.read", "bookings.write", "chat.read", "chat.send"],
};

/** Roles a user may assign: only roles strictly below their own (owners can create admins, etc). */
const RANK: Record<Role, number> = { SUPERADMIN: 100, OWNER: 80, ADMIN: 60, MANAGER: 40, AGENT: 20, TECHNICIAN: 10 };
export const canAssignRole = (actor: Role, target: Role) => RANK[actor] > RANK[target] || actor === "SUPERADMIN";

export function effectivePermissions(u: { role: Role; permissions: string[]; revoked: string[] }): Permission[] {
  const set = new Set<string>([...ROLE_DEFAULTS[u.role], ...u.permissions]);
  if (u.role !== "OWNER" && u.role !== "SUPERADMIN") u.revoked.forEach((p) => set.delete(p));
  return [...set].filter((p): p is Permission => (PERMISSIONS as readonly string[]).includes(p));
}
