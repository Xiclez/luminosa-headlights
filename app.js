/* Luminosa Headlight Restoration — prototype
   Everything here runs in the browser only (demo). Real version: Stripe for deposits,
   Twilio / WhatsApp Business + email for notifications, a database for bookings. */

const CONFIG = {
  prices: { car: 89, suv: 99, truck: 109 },
  fogAddon: 40,      // placeholder — confirm with client
  deposit: 25,       // placeholder — confirm with client
  hours: ["9:00", "10:30", "12:00", "1:30", "3:00", "4:30", "6:00"],
  phone: "432-222-8552",
};

/* ---------------- i18n ---------------- */
const ES = {
  "nav.work": "Trabajos", "nav.pricing": "Precios", "nav.how": "Cómo funciona", "nav.faq": "Preguntas", "nav.book": "Agendar",
  "hero.kicker": "Restauración de faros a domicilio · Midland–Odessa, TX",
  "hero.sub1": "¿Faros amarillos?", "hero.sub2": "Nosotros los arreglamos.",
  "hero.cta": "Agenda y aparta tu lugar", "hero.cta2": "Ver trabajos",
  "h3.c1k": "01 · Antes", "h3.c1t": "AMARILLOS. OPACOS. SIN LUZ.", "h3.c1p": "Años de sol oxidan la mica y le roban luz a tus faros de noche.",
  "h3.c2k": "02 · Restauración", "h3.c2t": "LIJAR · PULIR · SELLAR", "h3.c2p": "Lijado al agua en varias etapas, pulido a máquina y un sello con protección UV.",
  "h3.c3k": "03 · Donde te estaciones", "h3.c3t": "VAMOS A TI", "h3.c3p": "En tu cochera o en tu trabajo. Sin cambiar piezas, sin ir al taller.",
  "h3.c4k": "04 · Después", "h3.c4t": "COMO NUEVOS.", "h3.c4p": "Faros como de agencia desde $89.", "h3.cue": "Desliza", "h3.cue2": "Sigue deslizando",
  "h3.t1": "Daño UV", "h3.t2": "Capa oxidada", "h3.t3": "Luz débil y dispersa", "h3.t4": "Línea de pulido", "h3.t5": "Restaurado",
  "h3.t6": "Aún oxidado", "h3.t7": "Mica con sello UV", "h3.t8": "Como cristal", "h3.t9": "Incluye ambos faros",
  "hero.s1": "precio desde", "hero.s2b": "Vamos a ti", "hero.s2": "casa · trabajo · donde sea", "hero.s3": "likes en TikTok", "hero.s4": "We speak English",
  "work.title": "TRABAJOS RECIENTES", "work.more": "Más cada semana en",
  "price.meta": "Incluye ambos faros", "price.title": "PRECIOS", "price.car": "AUTOS", "price.suv": "SUVs", "price.truck": "TROCAS",
  "price.from": "DESDE", "price.popular": "EL MÁS PEDIDO",
  "price.f1": "Sedanes, coupés y hatchbacks", "price.f2": "Lijado, pulido y sellado UV completo", "price.f3": "Aprox. 45–60 minutos",
  "price.f4": "Crossovers, SUVs y minivans", "price.f5": "Aprox. 60 minutos", "price.f6": "Pickups y trocas grandes", "price.f7": "Aprox. 60–75 minutos",
  "price.book": "Agendar este", "price.select": "Elige tu vehículo", "price.drag": "Arrastra para girar", "price.loading": "Cargando garage…",
  "price.statTime": "Tiempo", "price.statSize": "Tamaño de mica",
  "price.note": "Extra: restauración de faros de niebla. El precio final se confirma en sitio según el estado. Un pequeño depósito aparta tu cita y se descuenta del total.",
  "how.meta": "Cuatro pasos · cero complicaciones", "how.title": "CÓMO FUNCIONA",
  "how.1t": "Elige tu horario", "how.1": "Escoge tu vehículo, el día y la hora que te queden.",
  "how.2t": "Aparta con depósito", "how.2": "Paga un pequeño depósito en línea para asegurar tu lugar. Se descuenta del total.",
  "how.3t": "Recibe tu confirmación", "how.3": "Te llega la confirmación por SMS, WhatsApp y correo — y un recordatorio un día antes.",
  "how.4t": "Vamos a ti", "how.4": "Restauramos tus faros en tu casa o trabajo. Pagas el resto cuando ves el resultado.",
  "book.meta": "Reservación en línea", "book.title": "AGENDA TU CITA",
  "bk.s1": "Vehículo", "bk.s2": "Fecha y hora", "bk.s3": "Tus datos", "bk.s4": "Depósito", "bk.s5": "Confirmado",
  "bk.q1": "¿Qué vamos a restaurar?", "bk.fog": "Agregar faros de niebla", "bk.year": "Año", "bk.make": "Marca", "bk.model": "Modelo",
  "bk.q2": "¿Cuándo te queda?", "bk.closed": "Domingos cerrado", "bk.pickday": "Elige un día para ver horarios disponibles.",
  "bk.q3": "¿Dónde te vemos?", "bk.name": "Nombre completo", "bk.phone": "Teléfono", "bk.city": "Ciudad", "bk.other": "Otra",
  "bk.addr": "Dirección del servicio", "bk.notes": "Notas (código de portón, estacionamiento, etc.)", "bk.notify": "Enviar mi confirmación por",
  "bk.q4": "Aparta con un depósito", "bk.demo": "MODO DEMO — no se hace ningún cargo real. Usa cualquier tarjeta de prueba (ej. 4242 4242 4242 4242).",
  "bk.card": "Número de tarjeta", "bk.exp": "Vencimiento", "bk.secure": "🔒 Pagos protegidos por Stripe. Los datos de tu tarjeta nunca pasan por nuestros servidores.",
  "bk.thanks": "¡Listo, quedó agendado!", "bk.code": "CÓDIGO DE RESERVA", "bk.cal": "Agregar a Google Calendar", "bk.again": "Agendar otro vehículo",
  "bk.back": "Atrás", "bk.est": "TOTAL ESTIMADO", "bk.next": "Continuar",
  "faq.meta": "Preguntas", "faq.title": "PREGUNTAS FRECUENTES",
  "faq.q1": "¿De verdad van a mi casa?", "faq.a1": "Sí. Somos 100% móviles en Midland, Odessa y alrededores — tu cochera, el estacionamiento de tu trabajo, hasta un RV park.",
  "faq.q2": "¿Cuánto dura?", "faq.a2": "Terminamos cada trabajo con un sellador con protección UV, así tus faros duran claros mucho más que con un kit casero.",
  "faq.q3": "¿Cómo funciona el depósito?", "faq.a3": "El depósito aparta tu horario y se descuenta de tu total. El resto lo pagas cuando terminamos.",
  "faq.q4": "¿Puedo cambiar mi cita?", "faq.a4": "Claro. Usa el enlace de tu mensaje de confirmación o mándanos mensaje al menos 24 horas antes.",
  "faq.q5": "Do you speak English?", "faq.a5": "Yes! We serve customers in English and Spanish.",
  "foot.contact": "Contacto", "foot.area": "Zona de servicio", "foot.surr": "y alrededores", "foot.follow": "Síguenos", "foot.owner": "Dueño", "foot.panel": "Abrir panel (demo)",
  "demo.pill": "Prototipo · Panel del dueño",
  "foot.proto": "Prototipo de Fadex Labs — solo demo, sin reservas ni pagos reales",
  "adm.title": "PANEL", "adm.sub": "Citas y depósitos", "adm.upcoming": "Próximas citas", "adm.log": "Notificaciones enviadas",
  "adm.note": "Prototipo: los datos viven solo en este navegador. En la versión real se conecta con Stripe, Twilio/WhatsApp Business y correo, y recibes una alerta por cada nueva cita.",
};
const EN = {}; // filled from the HTML defaults
const T = {
  en: {
    vehicle: { car: "Car", suv: "SUV", truck: "Truck" }, fog: "Fog lights", deposit: "Deposit due now", balance: "Due after service", service: "Headlight restoration",
    date: "Date", time: "Time", where: "Location", total: "Est. total",
    err1: "Pick your vehicle type to continue.", err2: "Pick a day and a time.", err3: "Please fill in name, phone and address.", err4: "Enter a valid test card number.",
    pay: (d) => `Pay $${d} deposit`, done: (b) => `See you ${b.dateLong} at ${b.time} in ${b.city}. We sent your confirmation and a reminder will go out the day before.`,
    sms: (b) => `Luminosa: Hi ${b.first}! Your headlight restoration is booked for ${b.dateShort} at ${b.time}. Deposit $${b.deposit} received. Reply C to confirm or R to reschedule.`,
    wa: (b) => `✅ Booking ${b.code} confirmed. ${b.vehicleLabel} · ${b.address}. We'll text you when we're on our way 🚗💡`,
    rem: (b) => `Reminder: tomorrow ${b.time} — Luminosa will be at ${b.address}.`,
    now: "now", tomorrow: "Tomorrow", newBooking: "New booking", confirmed: "Confirmed", pending: "Pending", completed: "Completed",
    confirm: "Confirm", complete: "Mark done", call: "Call", paid: "deposit paid",
    k1: "This week", k2: "Deposits collected", k3: "Pending to confirm", k4: "Est. revenue",
    sentConfirm: (b) => `Confirmation sent to ${b.name} by SMS + WhatsApp`,
    sentDone: (b) => `Thank-you + review request sent to ${b.name}`,
    toastNew: "New booking received — check your dashboard",
    logNew: (b) => `New booking ${b.code} · deposit $${b.deposit}`,
  },
  es: {
    vehicle: { car: "Auto", suv: "SUV", truck: "Troca" }, fog: "Faros de niebla", deposit: "Depósito a pagar hoy", balance: "Resto al terminar", service: "Restauración de faros",
    date: "Fecha", time: "Hora", where: "Lugar", total: "Total est.",
    err1: "Elige el tipo de vehículo para continuar.", err2: "Elige un día y una hora.", err3: "Completa nombre, teléfono y dirección.", err4: "Ingresa un número de tarjeta de prueba válido.",
    pay: (d) => `Pagar depósito de $${d}`, done: (b) => `Te vemos el ${b.dateLong} a las ${b.time} en ${b.city}. Ya te enviamos la confirmación y un día antes te llega un recordatorio.`,
    sms: (b) => `Luminosa: ¡Hola ${b.first}! Tu restauración de faros quedó para el ${b.dateShort} a las ${b.time}. Recibimos tu depósito de $${b.deposit}. Responde C para confirmar o R para cambiar.`,
    wa: (b) => `✅ Reserva ${b.code} confirmada. ${b.vehicleLabel} · ${b.address}. Te avisamos cuando vayamos en camino 🚗💡`,
    rem: (b) => `Recordatorio: mañana ${b.time} — Luminosa llega a ${b.address}.`,
    now: "ahora", tomorrow: "Mañana", newBooking: "Nueva cita", confirmed: "Confirmada", pending: "Pendiente", completed: "Terminada",
    confirm: "Confirmar", complete: "Terminada", call: "Llamar", paid: "depósito pagado",
    k1: "Esta semana", k2: "Depósitos cobrados", k3: "Por confirmar", k4: "Ingreso est.",
    sentConfirm: (b) => `Confirmación enviada a ${b.name} por SMS + WhatsApp`,
    sentDone: (b) => `Agradecimiento + solicitud de reseña enviada a ${b.name}`,
    toastNew: "Nueva cita recibida — revisa tu panel",
    logNew: (b) => `Nueva cita ${b.code} · depósito $${b.deposit}`,
  },
};
// storage can be blocked (private windows, embedded viewers) — never let it break the page
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
let lang = store.get("lum_lang") || "en";
const t = () => T[lang];
const locale = () => (lang === "es" ? "es-MX" : "en-US");

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (!(k in EN)) EN[k] = el.textContent;
    el.textContent = lang === "es" && ES[k] ? ES[k] : EN[k];
  });
  document.querySelectorAll(".lang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang));
  renderReels(); renderDays(); renderSlots(); updateFoot(); renderSummary(); renderAdmin();
  if (step === 5 && lastBooking) renderDone(lastBooking);
}
document.querySelectorAll(".lang button").forEach((b) =>
  b.addEventListener("click", () => { lang = b.dataset.lang; store.set("lum_lang", lang); applyLang(); })
);

/* ---------------- nav + reveal + hero ---------------- */
const nav = document.getElementById("nav");
addEventListener("scroll", () => nav.classList.toggle("scrolled", scrollY > 30), { passive: true });
document.querySelectorAll(".hero .reveal").forEach((el, i) => { el.style.animationDelay = i * 90 + "ms"; });
setTimeout(() => document.querySelector(".hero").classList.add("lit"), 500);

/* ---------------- pricing: game-style vehicle select ---------------- */
const garage = document.getElementById("garage");
const GARAGE = ["car", "suv", "truck"];
function selectVeh(v) {
  garage.dataset.veh = v;
  garage.querySelectorAll("[data-for]").forEach((el) => el.classList.toggle("on", el.dataset.for === v));
  garage.querySelectorAll(".gr-tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.veh === v));
  document.getElementById("grBook").dataset.book = v;
  document.getElementById("grIdx").textContent = "0" + (GARAGE.indexOf(v) + 1);
  garage.dispatchEvent(new CustomEvent("garage:select", { detail: v }));
}
const stepVeh = (d) => selectVeh(GARAGE[(GARAGE.indexOf(garage.dataset.veh) + d + 3) % 3]);
document.getElementById("grPrev").onclick = () => stepVeh(-1);
document.getElementById("grNext").onclick = () => stepVeh(1);
garage.querySelectorAll(".gr-tabs button").forEach((b) => (b.onclick = () => selectVeh(b.dataset.veh)));
garage.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); stepVeh(e.key === "ArrowLeft" ? -1 : 1); }
});
selectVeh(garage.dataset.veh);
// 3D turntable: load only when the section gets close, and only where WebGL2 works
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return;
  io.disconnect();
  let gl = null;
  try { gl = document.createElement("canvas").getContext("webgl2"); } catch {}
  if (gl) import("./garage3d.js").catch((er) => console.error("garage3d:", er));
}, { rootMargin: "600px 0px" }).observe(garage);

/* ---------------- reels ---------------- */
const REELS = [
  { img: "work-1.jpg", en: "10-second restoration", es: "Restauración en 10 segundos", place: "Midland, TX" },
  { img: "work-2.jpg", en: "He saved $1,500 on headlights", es: "Se ahorró $1,500 en faros", place: "Midland, TX" },
  { img: "work-3.jpg", en: "Craziest truck transformation", es: "La transformación más loca", place: "Midland, TX" },
  { img: "work-4.jpg", en: "Backyard restoration", es: "Restauración a domicilio", place: "West Odessa" },
  { img: "work-5.jpg", en: "Fog lights at an RV park", es: "Faros de niebla en un RV park", place: "Midland, TX" },
  { img: "work-6.jpg", en: "On site at Midland Memorial", es: "En el Midland Memorial", place: "Midland, TX" },
  { img: "work-7.jpg", en: "Chevy, good as new", es: "Chevy como nueva", place: "Midland, TX" },
  { img: "work-8.jpg", en: "Nissan GT-R", es: "Nissan GT-R", place: "Midland, TX" },
];
const reels = document.getElementById("reels");
function renderReels() {
  reels.innerHTML = REELS.map((r) => `
    <a class="reel" href="https://www.instagram.com/luminosaheadlights" target="_blank" rel="noopener">
      <img src="assets/work/${r.img}" alt="${r[lang]} — ${r.place}" loading="lazy">
      <span class="reel-play">▶</span>
      <div class="reel-meta"><span>${r.place}</span><b>${r[lang]}</b></div>
    </a>`).join("");
}
const wc = document.getElementById("wc");
function reelStep(dir) { const w = reels.querySelector(".reel").offsetWidth + 18; reels.scrollBy({ left: dir * w, behavior: "smooth" }); }
document.getElementById("wprev").onclick = () => reelStep(-1);
document.getElementById("wnext").onclick = () => reelStep(1);
reels.addEventListener("scroll", () => {
  const w = reels.querySelector(".reel").offsetWidth + 18;
  wc.textContent = String(Math.min(REELS.length, Math.round(reels.scrollLeft / w) + 1)).padStart(2, "0");
}, { passive: true });

/* ---------------- booking ---------------- */
let step = 1, lastBooking = null;
const S = { veh: null, fog: false, day: null, time: null };
const $ = (id) => document.getElementById(id);
const err = $("bkErr");

document.querySelectorAll("[data-book]").forEach((b) => b.addEventListener("click", () => {
  const r = document.querySelector(`input[name=veh][value=${b.dataset.book}]`); r.checked = true; S.veh = r.value;
  goStep(1); updateFoot(); $("book").scrollIntoView({ behavior: "smooth" });
}));
document.querySelectorAll("input[name=veh]").forEach((r) => r.addEventListener("change", () => { S.veh = r.value; updateFoot(); }));
$("addFog").addEventListener("change", (e) => { S.fog = e.target.checked; updateFoot(); });

const total = () => (S.veh ? CONFIG.prices[S.veh] + (S.fog ? CONFIG.fogAddon : 0) : 0);

// deterministic "already booked" slots so the calendar looks real
function busy(d, i) { const n = d.getDate() * 7 + d.getMonth() * 3 + i * 5; return n % 4 === 0 || (i === 0 && d.getDay() === 6); }
function nextDays() {
  const out = []; const d = new Date(); d.setHours(0, 0, 0, 0);
  for (let i = 1; i <= 21; i++) { const x = new Date(d); x.setDate(d.getDate() + i); out.push(x); }
  return out;
}
function renderDays() {
  const days = nextDays();
  $("calMonth").textContent = days[0].toLocaleDateString(locale(), { month: "long", year: "numeric" });
  $("days").innerHTML = days.map((d) => {
    const closed = d.getDay() === 0;
    const on = S.day && d.getTime() === S.day.getTime();
    return `<button class="day${on ? " on" : ""}" data-t="${d.getTime()}" ${closed ? "disabled" : ""}>
      <small>${d.toLocaleDateString(locale(), { weekday: "short" })}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString(locale(), { month: "short" })}</small></button>`;
  }).join("");
  $("days").querySelectorAll(".day").forEach((b) => b.onclick = () => { S.day = new Date(+b.dataset.t); S.time = null; renderDays(); renderSlots(); });
}
function renderSlots() {
  if (!S.day) return;
  $("slots").innerHTML = CONFIG.hours.map((h, i) => {
    const label = h + (i < 2 ? " AM" : " PM");
    const taken = busy(S.day, i) || load().some((b) => b.day === S.day.getTime() && b.time === label);
    return `<button class="slot${S.time === label ? " on" : ""}" ${taken ? "disabled" : ""} data-h="${label}">${label}</button>`;
  }).join("");
  $("slots").querySelectorAll(".slot").forEach((b) => b.onclick = () => { S.time = b.dataset.h; renderSlots(); });
}

function val(id) { return $(id).value.trim(); }
function mark(id, bad) { $(id).classList.toggle("bad", bad); return !bad; }
function validate() {
  err.textContent = "";
  if (step === 1 && !S.veh) return (err.textContent = t().err1), false;
  if (step === 2 && !(S.day && S.time)) return (err.textContent = t().err2), false;
  if (step === 3) {
    const ok = [mark("cName", !val("cName")), mark("cPhone", val("cPhone").replace(/\D/g, "").length < 10), mark("cAddr", !val("cAddr"))].every(Boolean);
    if (!ok) return (err.textContent = t().err3), false;
  }
  if (step === 4 && !mark("pCard", val("pCard").replace(/\D/g, "").length < 15)) return (err.textContent = t().err4), false;
  return true;
}

function goStep(n) {
  step = n;
  document.querySelectorAll(".bk-pane").forEach((p) => p.classList.toggle("on", +p.dataset.pane === n));
  document.querySelectorAll("#bkSteps li").forEach((li, i) => { li.classList.toggle("on", i + 1 === n); li.classList.toggle("done", i + 1 < n); });
  $("bkFoot").style.display = n === 5 ? "none" : "";
  $("bkBack").style.visibility = n > 1 && n < 5 ? "visible" : "hidden";
  if (n === 4) renderSummary();
  updateFoot();
}
function updateFoot() {
  $("bkTotal").textContent = S.veh ? `$${total()}` : "—";
  const next = $("bkNext");
  if (step === 4) next.textContent = t().pay(CONFIG.deposit);
  else next.textContent = lang === "es" ? ES["bk.next"] : EN["bk.next"] || "Continue";
}
function renderSummary() {
  if (!S.veh) return;
  const rows = [
    [t().service, `${t().vehicle[S.veh]} · $${CONFIG.prices[S.veh]}`],
    S.fog ? [t().fog, `+$${CONFIG.fogAddon}`] : null,
    S.day ? [t().date, `${S.day.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" })}, ${S.time}`] : null,
    val("cAddr") ? [t().where, `${val("cAddr")}, ${val("cCity")}`] : null,
    [t().total, `$${total()}`],
    [t().balance, `$${total() - CONFIG.deposit}`],
  ].filter(Boolean);
  $("summary").innerHTML = rows.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("") +
    `<div class="row big"><span>${t().deposit}</span><span>$${CONFIG.deposit}</span></div>`;
}

$("bkNext").onclick = () => {
  if (!validate()) return;
  if (step === 4) return pay();
  goStep(step + 1);
};
$("bkBack").onclick = () => { err.textContent = ""; goStep(step - 1); };

// card formatting
$("pCard").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim(); });
$("pExp").addEventListener("input", (e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 4); e.target.value = v.length > 2 ? v.slice(0, 2) + " / " + v.slice(2) : v; });

function pay() {
  const btn = $("bkNext"); btn.disabled = true; btn.textContent = "…";
  setTimeout(() => {
    btn.disabled = false;
    const name = val("cName");
    const b = {
      id: Date.now(), code: "LUM-" + Math.floor(1000 + Math.random() * 9000),
      name, first: name.split(" ")[0], phone: val("cPhone"), email: val("cEmail"),
      address: val("cAddr"), city: val("cCity"), notes: val("cNotes"),
      veh: S.veh, fog: S.fog, car: [val("vYear"), val("vMake"), val("vModel")].filter(Boolean).join(" "),
      day: S.day.getTime(), time: S.time, total: total(), deposit: CONFIG.deposit, status: "pending", isNew: true,
    };
    saveBooking(b); lastBooking = b;
    addLog(t().logNew(b));
    goStep(5); renderDone(b);
    setTimeout(() => toast(t().toastNew), 2600);
  }, 1300);
}
function enrich(b) {
  const d = new Date(b.day);
  return { ...b,
    dateLong: d.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" }),
    dateShort: d.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric" }),
    vehicleLabel: t().vehicle[b.veh] + (b.car ? ` (${b.car})` : "") + (b.fog ? ` + ${t().fog}` : ""),
  };
}
function renderDone(raw) {
  const b = enrich(raw);
  $("doneText").textContent = t().done(b);
  $("doneCode").textContent = b.code;
  setCalLink(raw);
  $("phTime").textContent = new Date().toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
  const n = [
    ["notif1", "Messages", t().now, "Luminosa", t().sms(b)],
    ["notif2", "WhatsApp", t().now, "Luminosa Headlights", t().wa(b)],
    ["notif3", "Messages", t().tomorrow, "Luminosa", t().rem(b)],
  ];
  n.forEach(([id, app, when, who, msg], i) => {
    const el = $(id); el.classList.remove("show");
    el.innerHTML = `<div class="ap"><span>${app}</span><span>${when}</span></div><b>${who}</b>${msg}`;
    setTimeout(() => el.classList.add("show"), 500 + i * 900);
  });
}
$("againBtn").onclick = () => {
  Object.assign(S, { veh: null, fog: false, day: null, time: null });
  document.querySelectorAll("input[name=veh]").forEach((r) => (r.checked = false));
  $("addFog").checked = false; ["vYear", "vMake", "vModel", "pCard", "pExp", "pCvc"].forEach((id) => ($(id).value = ""));
  $("slots").innerHTML = ""; renderDays(); goStep(1);
};
function setCalLink(b) {
  if (!b) return;
  const [hm, ap] = b.time.split(" "); let [h, m] = hm.split(":").map(Number); if (ap === "PM" && h !== 12) h += 12;
  const s = new Date(b.day); s.setHours(h, m); const e = new Date(s.getTime() + 75 * 60000);
  const f = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const q = new URLSearchParams({
    action: "TEMPLATE", text: `Luminosa — Headlight restoration (${b.code})`, dates: `${f(s)}/${f(e)}`,
    location: `${b.address}, ${b.city}, TX`, details: `Call ${CONFIG.phone} to reschedule.`,
  });
  $("icsBtn").href = "https://calendar.google.com/calendar/render?" + q.toString();
};

/* ---------------- storage + owner dashboard (demo) ---------------- */
function seed() {
  const d = (n) => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); if (x.getDay() === 0) x.setDate(x.getDate() + 1); return x.getTime(); };
  return [
    { id: 1, code: "LUM-4821", name: "Marcus Reed", phone: "(432) 555-0142", address: "2210 W Wall St", city: "Midland", veh: "truck", car: "2019 Ford F-250", fog: true, day: d(1), time: "10:30 AM", total: 149, deposit: 25, status: "confirmed" },
    { id: 2, code: "LUM-4836", name: "Ana Gutiérrez", phone: "(432) 555-0198", address: "1408 N Grandview Ave", city: "Odessa", veh: "suv", car: "2016 Honda CR-V", fog: false, day: d(1), time: "1:30 PM", total: 99, deposit: 25, status: "pending" },
    { id: 3, code: "LUM-4840", name: "Tyler Brooks", phone: "(432) 555-0117", address: "Midland Memorial Hospital – Lot B", city: "Midland", veh: "car", car: "2014 Honda Accord", fog: false, day: d(2), time: "12:00 PM", total: 89, deposit: 25, status: "pending" },
  ];
}
const load = () => JSON.parse(store.get("lum_bookings") || "null") || seed();
const save = (list) => store.set("lum_bookings", JSON.stringify(list));
function saveBooking(b) { const l = load().map((x) => ({ ...x, isNew: false })); l.push(b); save(l); renderAdmin(); }
function addLog(msg) {
  const l = JSON.parse(store.get("lum_log") || "[]");
  l.unshift({ msg, at: Date.now() }); store.set("lum_log", JSON.stringify(l.slice(0, 12))); renderAdmin();
}
function renderAdmin() {
  const mins = (s) => { const [hm, ap] = s.split(" "); let [h, m] = hm.split(":").map(Number); if (ap === "PM" && h !== 12) h += 12; return h * 60 + m; };
  const list = load().sort((a, b) => a.day - b.day || mins(a.time) - mins(b.time));
  const tt = t();
  const kp = [
    [tt.k1, list.length, ""], [tt.k2, "$" + list.reduce((s, b) => s + b.deposit, 0), "Stripe"],
    [tt.k3, list.filter((b) => b.status === "pending").length, ""], [tt.k4, "$" + list.reduce((s, b) => s + b.total, 0), ""],
  ];
  $("kpis").innerHTML = kp.map(([a, b, c]) => `<div class="kpi"><span>${a}</span><b>${b}</b>${c ? `<em>${c}</em>` : ""}</div>`).join("");
  $("appts").innerHTML = list.map((raw) => {
    const b = enrich(raw);
    const st = { pending: tt.pending, confirmed: tt.confirmed, done: tt.completed }[b.status];
    return `<div class="appt${b.isNew ? " new" : ""}">
      <div class="appt-top"><b>${b.dateShort} · ${b.time}</b><span class="st st-${b.status}">${b.isNew ? tt.newBooking + " · " : ""}${st}</span></div>
      <p><b style="color:var(--text)">${b.name}</b> · ${b.phone} · ${b.code}</p>
      <p>${b.vehicleLabel} — $${b.total} (${tt.paid} $${b.deposit} ✓)</p>
      <p>📍 ${b.address}, ${b.city}</p>
      <div class="acts">
        ${b.status === "pending" ? `<button class="btn btn-amber" data-act="confirm" data-id="${b.id}">${tt.confirm}</button>` : ""}
        ${b.status === "confirmed" ? `<button class="btn btn-line" data-act="done" data-id="${b.id}">${tt.complete}</button>` : ""}
        <a class="btn btn-ghost" href="tel:${b.phone}">${tt.call}</a>
      </div></div>`;
  }).join("");
  const log = JSON.parse(store.get("lum_log") || "[]");
  $("log").innerHTML = log.length ? log.map((l) => `<div><small>${new Date(l.at).toLocaleString(locale(), { hour: "numeric", minute: "2-digit", month: "short", day: "numeric" })}</small>${l.msg}</div>`).join("")
    : `<div><small>—</small>${lang === "es" ? "Haz una reserva de prueba para ver las notificaciones aquí." : "Make a test booking to see notifications here."}</div>`;
  $("appts").querySelectorAll("[data-act]").forEach((btn) => btn.onclick = () => {
    const l = load(); const b = l.find((x) => x.id == btn.dataset.id);
    if (btn.dataset.act === "confirm") { b.status = "confirmed"; addLog(tt.sentConfirm(b)); toast(tt.sentConfirm(b)); }
    else { b.status = "done"; addLog(tt.sentDone(b)); toast(tt.sentDone(b)); }
    b.isNew = false; save(l); renderAdmin();
  });
}
const admin = $("admin");
const openAdmin = () => { renderAdmin(); admin.classList.add("open"); admin.setAttribute("aria-hidden", "false"); };
const closeAdmin = () => { admin.classList.remove("open"); admin.setAttribute("aria-hidden", "true"); };
$("demoPill").onclick = openAdmin; $("openAdmin").onclick = openAdmin; $("closeAdmin").onclick = closeAdmin;
admin.addEventListener("click", (e) => { if (e.target === admin) closeAdmin(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") closeAdmin(); });

let toastT;
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 3200); }

/* ---------------- init ---------------- */
applyLang();
goStep(1);
