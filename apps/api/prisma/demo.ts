/**
 * Demo data so the site and the admin panel have something to show.
 *   docker compose exec api npm run db:demo
 * Re-running wipes the previous demo data first (customers tagged "demo", users @demo.luminosa.test).
 * Never run against a production database with real customers you care about.
 */
import { hash } from "@node-rs/argon2";
import { db, type BookingStatus, type Customer, type PaymentProvider } from "../src/lib/db.ts";
import { addDaysStr, openSlots, settingsOf, todayIn } from "../src/lib/settings.ts";
import { zonedToUtc } from "../src/lib/util.ts";

const slug = process.env.DEFAULT_TENANT_SLUG ?? "luminosa";
const tenant = await db.tenant.findUniqueOrThrow({ where: { slug } });
const tz = tenant.timezone;
const settings = settingsOf(tenant);
const DEMO_DOMAIN = "@demo.luminosa.test";

// deterministic randomness so every run looks the same
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const chance = (p: number) => rnd() < p;

// ---------- wipe previous demo ----------
const old = await db.customer.findMany({ where: { tenantId: tenant.id, tags: { has: "demo" } }, select: { id: true } });
const oldIds = old.map((c) => c.id);
await db.payment.deleteMany({ where: { booking: { customerId: { in: oldIds } } } });
await db.booking.deleteMany({ where: { customerId: { in: oldIds } } });
await db.customer.deleteMany({ where: { id: { in: oldIds } } }); // conversations/messages cascade
await db.campaign.deleteMany({ where: { tenantId: tenant.id, name: { startsWith: "[Demo]" } } });
await db.availabilityBlock.deleteMany({ where: { tenantId: tenant.id, createdById: "demo" } });
await db.user.deleteMany({ where: { email: { endsWith: DEMO_DOMAIN } } });

// ---------- team ----------
const pw = await hash("DemoPass-2026");
const carlos = await db.user.create({ data: { tenantId: tenant.id, email: `carlos${DEMO_DOMAIN}`, name: "Carlos Méndez", role: "TECHNICIAN", passwordHash: pw } });
const jess = await db.user.create({ data: { tenantId: tenant.id, email: `jess${DEMO_DOMAIN}`, name: "Jess Parker", role: "AGENT", passwordHash: pw } });
await db.user.create({ data: { tenantId: tenant.id, email: `maria${DEMO_DOMAIN}`, name: "María López", role: "MANAGER", passwordHash: pw } });
const techs = [carlos.id, carlos.id, null];

// ---------- customers ----------
const FIRST_EN = ["Marcus", "Tyler", "Ashley", "Brandon", "Kayla", "Dustin", "Megan", "Cody", "Brittany", "Travis", "Hannah", "Logan", "Shelby", "Wyatt", "Morgan", "Colton"];
const FIRST_ES = ["Ana", "José", "Guadalupe", "Luis", "María", "Jesús", "Rosa", "Miguel", "Alejandra", "Ricardo", "Yesenia", "Francisco", "Leticia", "Armando"];
const LAST_EN = ["Reed", "Brooks", "Walker", "Hughes", "Cooper", "Price", "Bennett", "Sanders", "Foster", "Hayes", "Barnes", "Coleman"];
const LAST_ES = ["Gutiérrez", "Hernández", "Ramírez", "Torres", "Flores", "Rivera", "Morales", "Ortiz", "Castillo", "Vargas", "Delgado", "Rojas"];
const STREETS = ["W Wall St", "N Grandview Ave", "Andrews Hwy", "N Big Spring St", "E 42nd St", "W Illinois Ave", "N Midkiff Rd", "W University Blvd", "Tanglewood Ln", "E Yukon Rd", "N County Rd W", "Golf Course Rd"];
const CARS: Record<string, string[]> = {
  car: ["2014 Honda Accord", "2016 Toyota Camry", "2013 Nissan Altima", "2017 Hyundai Elantra", "2015 Ford Fusion", "2012 Chevy Malibu", "2018 Honda Civic"],
  suv: ["2016 Honda CR-V", "2015 Toyota RAV4", "2017 Jeep Grand Cherokee", "2014 Chevy Tahoe", "2018 Ford Explorer", "2013 GMC Yukon"],
  truck: ["2019 Ford F-250", "2017 Chevy Silverado", "2016 Ram 1500", "2018 Toyota Tacoma", "2015 Ford F-150", "2020 GMC Sierra"],
};
const services = await db.service.findMany({ where: { tenantId: tenant.id } });
const svc = (k: string) => services.find((s) => s.key === k)!;
const fog = svc("fog");

const customers: Customer[] = [];
for (let i = 0; i < 42; i++) {
  const es = chance(0.45);
  const name = `${pick(es ? FIRST_ES : FIRST_EN)} ${pick(es ? LAST_ES : LAST_EN)}`;
  const tags = ["demo"];
  if (chance(0.12)) tags.push("vip");
  if (chance(0.08)) tags.push("flotilla");
  if (chance(0.2)) tags.push("referido");
  customers.push(await db.customer.create({
    data: {
      tenantId: tenant.id, name, lang: es ? "es" : "en", tags,
      phone: `+1432555${String(1000 + i * 37).slice(-4)}`,
      email: chance(0.6) ? `${name.split(" ")[0].toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}${i}@example.com` : null,
      marketingOptIn: !chance(0.07),
      createdAt: new Date(Date.now() - (30 + rnd() * 120) * 86400_000),
    },
  }));
}

// ---------- availability exceptions (demo) ----------
const today = todayIn(tz);
const vacationStart = addDaysStr(today, 16);
const blocks = [
  { startDate: vacationStart, endDate: addDaysStr(vacationStart, 3), startTime: null, endTime: null }, // a few days off
  { startDate: addDaysStr(today, 5), endDate: addDaysStr(today, 5), startTime: "13:00", endTime: "19:00" }, // afternoon off
];
for (const b of blocks) await db.availabilityBlock.create({ data: { ...b, tenantId: tenant.id, createdById: "demo" } });

// ---------- bookings + payments ----------
const taken = new Set((await db.booking.findMany({ where: { tenantId: tenant.id }, select: { startsAt: true } })).map((b) => b.startsAt.getTime()));
const stripeFee = (c: number) => Math.round(c * 0.029) + 30;
const paypalFee = (c: number) => Math.round(c * 0.0349) + 49;
const STRIPE_METHODS = ["card", "card", "card", "apple_pay", "apple_pay", "google_pay", "link", "cashapp"];
let codeN = 1000;

async function makeBooking(date: string, time: string, status: BookingStatus) {
  const at = zonedToUtc(date, time, tz);
  if (taken.has(at.getTime())) return null;
  taken.add(at.getTime());
  const c = pick(customers);
  const key = pick(["car", "car", "suv", "suv", "truck"]);
  const main = svc(key);
  const withFog = chance(0.3);
  const total = main.priceCents + (withFog ? fog.priceCents : 0);
  const deposit = settings.depositCents;
  const city = pick(settings.cities.slice(0, 3).concat(["Midland", "Odessa"]));
  const past = at.getTime() < Date.now();
  const b = await db.booking.create({
    data: {
      tenantId: tenant.id, code: `${settings.codePrefix}-D${codeN++}`, customerId: c.id, serviceId: main.id,
      addons: withFog ? [{ key: "fog", nameEn: fog.nameEn, nameEs: fog.nameEs, priceCents: fog.priceCents }] : [],
      vehicle: pick(CARS[key]), address: `${100 + Math.floor(rnd() * 4800)} ${pick(STREETS)}`, city,
      notes: chance(0.15) ? pick(["Gate code 4412", "Park in the back lot", "Call when outside", "Truck is in the driveway"]) : null,
      startsAt: at, endsAt: new Date(at.getTime() + main.durationMin * 60_000), status, totalCents: total, depositCents: deposit,
      assigneeId: status === "PENDING_PAYMENT" ? null : pick(techs),
      holdExpiresAt: status === "PENDING_PAYMENT" ? new Date(Date.now() + 15 * 60_000) : null,
      createdAt: new Date(at.getTime() - (1 + rnd() * 6) * 86400_000),
    },
  });
  if (status === "PENDING_PAYMENT") return b;
  // deposit online
  const viaPaypal = chance(0.22);
  const provider: PaymentProvider = viaPaypal ? "PAYPAL" : "STRIPE";
  const fee = viaPaypal ? paypalFee(deposit) : stripeFee(deposit);
  const depositPaidAt = new Date(Math.min(b.createdAt.getTime() + 60_000, Date.now()));
  let paid = deposit;
  await db.payment.create({
    data: {
      tenantId: tenant.id, bookingId: b.id, provider, providerRef: `demo_${provider.toLowerCase()}_${b.id}`,
      method: viaPaypal ? (chance(0.4) ? "venmo" : "paypal") : pick(STRIPE_METHODS), status: "SUCCEEDED",
      amountCents: deposit, feeCents: fee, netCents: deposit - fee, paidAt: depositPaidAt,
    },
  });
  // cancelled with refund now and then
  if (status === "CANCELLED" && chance(0.5)) {
    await db.payment.update({ where: { provider_providerRef: { provider, providerRef: `demo_${provider.toLowerCase()}_${b.id}` } }, data: { status: "REFUNDED", refundedCents: deposit, netCents: -fee } });
    paid = 0;
  }
  // balance collected on site when the job was done
  if (status === "COMPLETED" && past) {
    const balance = total - deposit;
    const onSite = pick(["cash", "cash", "zelle", "card_reader"]);
    const tapFee = onSite === "card_reader" ? Math.round(balance * 0.027) + 5 : 0;
    await db.payment.create({
      data: {
        tenantId: tenant.id, bookingId: b.id, provider: onSite === "card_reader" ? "STRIPE" : "CASH", providerRef: `demo_site_${b.id}`,
        method: onSite, status: "SUCCEEDED", amountCents: balance, feeCents: tapFee, netCents: balance - tapFee, paidAt: b.endsAt,
      },
    });
    paid += balance;
  }
  await db.booking.update({ where: { id: b.id }, data: { paidCents: paid } });
  return b;
}

let made = 0;
// history: last 100 days
for (let d = -100; d <= -1; d++) {
  const date = addDaysStr(today, d);
  const slots = openSlots(settings, date, []);
  const ramp = 0.25 + 0.35 * ((d + 100) / 100); // business growing over time
  for (const time of slots) {
    if (!chance(ramp)) continue;
    const status: BookingStatus = chance(0.88) ? "COMPLETED" : chance(0.6) ? "CANCELLED" : "NO_SHOW";
    if (await makeBooking(date, time, status)) made++;
  }
}
// today: one done, one in progress, one on the way, one later
{
  const slots = openSlots(settings, today, blocks);
  const states: BookingStatus[] = ["COMPLETED", "IN_PROGRESS", "ON_THE_WAY", "CONFIRMED", "CONFIRMED"];
  for (const [i, time] of slots.slice(0, states.length).entries()) if (await makeBooking(today, time, states[i])) made++;
}
// upcoming: next 3 weeks, busier near-term, respecting time off
for (let d = 1; d <= 21; d++) {
  const date = addDaysStr(today, d);
  const slots = openSlots(settings, date, blocks);
  const p = d <= 7 ? 0.55 : 0.25;
  for (const time of slots) if (chance(p) && (await makeBooking(date, time, chance(0.93) ? "CONFIRMED" : "PENDING_PAYMENT"))) made++;
}

// ---------- WhatsApp conversations ----------
const THREADS = [
  { lang: "en", msgs: [["in", "Hi! How much for headlights on a 2016 Tahoe?"], ["out", "Hi! SUVs are $99 for both headlights, done at your place in about an hour. Want me to send you the booking link?"], ["in", "Yes please"], ["out", "Here you go: https://luminosaheadlights.com/#book 🙌"]] },
  { lang: "es", msgs: [["in", "Buenas, ¿van hasta Andrews?"], ["out", "¡Hola! Sí, cubrimos Andrews. ¿Qué vehículo tienes?"], ["in", "Una troca Silverado 2017, los faros están bien amarillos"], ["out", "Las trocas son $109 ambos faros. ¿Qué día te queda?"], ["in", "¿El sábado en la mañana?"]] },
  { lang: "en", msgs: [["in", "Can you do fog lights too?"], ["out", "Yes! Fog lights are +$20 added to any vehicle."], ["in", "Perfect, booking now"]] },
  { lang: "es", msgs: [["in", "Quedaron increíbles los faros, gracias 🙏"], ["out", "¡Gracias a ti! Si puedes dejarnos una reseña nos ayudas muchísimo ⭐"]] },
  { lang: "en", msgs: [["in", "Running 10 min late, sorry!"], ["out", "No problem, we'll be there. Thanks for the heads up!"]] },
  { lang: "en", msgs: [["in", "Do you guys do fleet pricing? We have 6 work trucks"], ["out", "We do! For 5+ vehicles we offer a fleet rate. Can I get your company name and location?"], ["in", "Permian Oilfield Services, Odessa"]] },
  { lang: "es", msgs: [["in", "¿Aceptan Zelle?"], ["out", "¡Sí! El depósito se paga en línea y el resto puede ser efectivo, Zelle o tarjeta."]] },
  { lang: "en", msgs: [["in", "STOP"]] },
];
for (const [i, th] of THREADS.entries()) {
  const c = customers.filter((x) => x.lang === th.lang)[i] ?? customers[i];
  const start = Date.now() - (THREADS.length - i) * 5 * 3600_000;
  const conv = await db.conversation.upsert({
    where: { tenantId_customerId: { tenantId: tenant.id, customerId: c.id } }, create: { tenantId: tenant.id, customerId: c.id }, update: {},
  });
  for (const [j, [dir, body]] of th.msgs.entries()) {
    await db.message.create({
      data: {
        conversationId: conv.id, direction: dir, body, source: dir === "in" ? "customer" : "manual",
        status: dir === "in" ? "delivered" : "read", userId: dir === "out" ? jess.id : null, createdAt: new Date(start + j * 4 * 60_000),
      },
    });
  }
  const last = th.msgs[th.msgs.length - 1];
  await db.conversation.update({
    where: { id: conv.id },
    data: {
      lastPreview: last[1], lastMessageAt: new Date(start + (th.msgs.length - 1) * 4 * 60_000),
      unread: last[0] === "in" ? th.msgs.filter((m) => m[0] === "in").length : 0, assigneeId: i % 3 === 0 ? jess.id : null,
      status: i === 3 ? "CLOSED" : "OPEN",
    },
  });
  if (last[1] === "STOP") await db.customer.update({ where: { id: c.id }, data: { marketingOptIn: false } });
}
// automated confirmation in each upcoming customer's thread
const upcoming = await db.booking.findMany({ where: { tenantId: tenant.id, status: "CONFIRMED", startsAt: { gt: new Date() }, customer: { tags: { has: "demo" } } }, include: { customer: true }, take: 10 });
for (const b of upcoming) {
  const conv = await db.conversation.upsert({ where: { tenantId_customerId: { tenantId: tenant.id, customerId: b.customerId } }, create: { tenantId: tenant.id, customerId: b.customerId }, update: {} });
  const body = b.customer.lang === "es" ? `✅ ¡Hola ${b.customer.name.split(" ")[0]}! Tu cita ${b.code} está confirmada.` : `✅ Hi ${b.customer.name.split(" ")[0]}! Your booking ${b.code} is confirmed.`;
  await db.message.create({ data: { conversationId: conv.id, direction: "out", body, source: "automation", status: "read", createdAt: b.createdAt } });
  await db.conversation.update({ where: { id: conv.id }, data: { lastPreview: body, lastMessageAt: b.createdAt } });
}

// ---------- campaigns ----------
const optedIn = await db.customer.count({ where: { tenantId: tenant.id, marketingOptIn: true, tags: { has: "demo" } } });
await db.campaign.createMany({
  data: [
    { tenantId: tenant.id, name: "[Demo] Black Friday fog lights", body: "Hi {{first}}! This week only: fog light restoration 50% off with any headlight service. Reply to book 💡\n\nReply STOP to opt out.", status: "SENT", totalCount: optedIn, sentCount: optedIn - 2, failedCount: 2, createdAt: new Date(Date.now() - 15 * 86400_000) },
    { tenantId: tenant.id, name: "[Demo] Recuperar clientes 6 meses", body: "Hola {{first}} 👋 Ya pasaron 6 meses desde tu restauración. Te damos 15% en tu próximo servicio. ¡Responde y agendamos!", audience: { lastBookingBeforeDays: 60, lang: "es" }, status: "DRAFT" },
    { tenantId: tenant.id, name: "[Demo] Aviso de vacaciones", body: `Heads up {{first}}: we're closed ${vacationStart} for a few days. Book before then!`, status: "CANCELLED" },
  ],
});

const n = await db.booking.count({ where: { customer: { tags: { has: "demo" } } } });
console.log(`demo ready: ${customers.length} customers, ${n} bookings (${made} new), ${THREADS.length} chats, 3 users (password DemoPass-2026), ${blocks.length} time-off blocks`);
await db.$disconnect();
