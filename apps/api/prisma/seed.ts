/**
 * First-run seed: the Luminosa tenant, its catalog, the business owner, and (optionally) a platform superadmin.
 * Idempotent — safe to run on every deploy.
 */
import { hash } from "@node-rs/argon2";
import { db } from "../src/lib/db.ts";
import { DEFAULT_SETTINGS } from "../src/lib/settings.ts";

const slug = process.env.DEFAULT_TENANT_SLUG ?? "luminosa";

const tenant = await db.tenant.upsert({
  where: { slug },
  create: {
    slug, name: "Luminosa Headlight Restoration", phone: "+14322228552", timezone: "America/Chicago",
    domains: (process.env.SEED_TENANT_DOMAINS ?? "localhost").split(",").map((d) => d.trim()).filter(Boolean),
    settings: DEFAULT_SETTINGS,
  },
  update: {},
});

const services = [
  { key: "car", nameEn: "Cars", nameEs: "Autos", priceCents: 8900, durationMin: 60, sort: 1 },
  { key: "suv", nameEn: "SUVs", nameEs: "SUVs", priceCents: 9900, durationMin: 60, sort: 2 },
  { key: "truck", nameEn: "Trucks", nameEs: "Trocas", priceCents: 10900, durationMin: 75, sort: 3 },
  { key: "fog", nameEn: "Fog light restoration", nameEs: "Restauración de faros de niebla", priceCents: 2000, durationMin: 15, sort: 10, isAddon: true },
];
for (const s of services) {
  await db.service.upsert({ where: { tenantId_key: { tenantId: tenant.id, key: s.key } }, create: { ...s, tenantId: tenant.id }, update: {} });
}

async function ensureUser(email: string | undefined, password: string | undefined, role: "OWNER" | "SUPERADMIN", name: string, tenantId: string | null) {
  if (!email || !password) return;
  const exists = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  if (exists) return;
  await db.user.create({ data: { email: email.toLowerCase(), name, role, tenantId, passwordHash: await hash(password) } });
  console.log(`created ${role} ${email}`);
}

await ensureUser(process.env.SEED_OWNER_EMAIL, process.env.SEED_OWNER_PASSWORD, "OWNER", "Owner", tenant.id);
await ensureUser(process.env.SEED_SUPERADMIN_EMAIL, process.env.SEED_SUPERADMIN_PASSWORD, "SUPERADMIN", "Platform admin", null);

console.log(`seeded tenant ${tenant.slug}`);
await db.$disconnect();
