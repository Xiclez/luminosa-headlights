/* Luminosa Headlight Restoration — public site.
   Bookings, availability and payments go through the API (/api/public). CONFIG is the offline fallback;
   live prices, deposit and payment providers are managed from the admin panel (/admin). */

const CONFIG = {
  prices: { car: 89, suv: 99, truck: 109 },
  fogAddon: 20,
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
  "ba.meta": "Desliza para comparar", "ba.title": "ANTES / DESPUÉS", "ba.before": "ANTES", "ba.after": "DESPUÉS", "ba.mode": "Vista 3D",
  "ba.lead": "Los faros opacos y amarillos te quitan visibilidad de noche y hacen que cualquier carro se vea más viejo. Los lijamos, pulimos y sellamos hasta dejarlos como cristal, en tu propia cochera.",
  "ba.t1": "Más luz y más seguridad de noche", "ba.t2": "Protección cerámica que dura hasta 3 años", "ba.t3": "Una fracción de lo que cuestan faros nuevos",
  "gal.meta": "Trabajos reales · Midland–Odessa", "gal.title": "FOTOS DE ANTES Y DESPUÉS", "gal.more": "Ver más fotos",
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
  "how.3t": "Recibe tu confirmación", "how.3": "Te llega la confirmación por mensaje de texto o correo, y un recordatorio un día antes.",
  "how.4t": "Vamos a ti", "how.4": "Restauramos tus faros en tu casa o trabajo. Pagas el resto cuando ves el resultado.",
  "book.meta": "Reservación en línea", "book.title": "AGENDA TU CITA",
  "bk.s1": "Vehículo", "bk.s2": "Fecha y hora", "bk.s3": "Tus datos", "bk.s4": "Depósito", "bk.s5": "Confirmado",
  "bk.q1": "¿Qué vamos a restaurar?", "bk.fog": "Agregar faros de niebla", "bk.year": "Año", "bk.make": "Marca", "bk.model": "Modelo",
  "bk.q2": "¿Qué día quieres tu cita?", "bk.q2b": "¿A qué hora quieres tu cita?", "bk.closed": "Domingos cerrado", "bk.pickday": "Elige un día para ver horarios disponibles.",
  "bk.q3": "¿Dónde te vemos?", "bk.name": "Nombre completo", "bk.phone": "Teléfono", "bk.city": "Ciudad", "bk.other": "Otra",
  "bk.addr": "Dirección del servicio", "bk.notes": "Notas (código de portón, estacionamiento, etc.)", "bk.notify": "Enviarme la confirmación y el recordatorio por",
  "bk.chSms": "Mensaje de texto", "bk.chEmail": "Correo electrónico",
  "bk.smsTerms": "Al elegir mensaje de texto aceptas recibir textos de Luminosa Headlights sobre tu cita (confirmación, recordatorio, recibo). Pueden aplicar cargos por mensajes y datos. Responde STOP para dejar de recibirlos o HELP para ayuda.", "bk.email": "Correo", "bk.optional": "(opcional)",
  "bk.q4": "Aparta con un depósito", "bk.or": "o",
  "bk.secure": "🔒 Pago seguro con Stripe y PayPal. Los datos de tu tarjeta nunca pasan por nuestros servidores.",
  "bk.thanks": "¡Listo, quedó agendado!", "bk.code": "CÓDIGO DE RESERVA", "bk.cal": "Agregar a Google Calendar", "bk.again": "Agendar otro vehículo",
  "bk.back": "Atrás", "bk.est": "TOTAL ESTIMADO", "bk.next": "Continuar",
  "bk.tapveh": "Toca tu vehículo para continuar.",
  "bk.car": "Vehículo: año, marca y modelo (opcional)",
  "bk.optin": "Sí, quiero recibir ofertas y novedades de Luminosa Headlights por mi medio preferido (mensaje de texto o correo). Opcional: no es necesario para agendar. Puedo responder STOP o darme de baja en cualquier momento.",
  "bk.terms1": "He leído y acepto el", "bk.terms2": "Aviso de Privacidad y Términos", "bk.terms3": ". Necesario para agendar.",
  "bk.termsErr": "Acepta el Aviso de Privacidad y Términos para continuar.",
  "pm.title": "Un detalle sobre el precio",
  "pm.body": "Nuestros precios se basan en faros de tamaño estándar. Algunos modelos tienen micas más grandes o más chicas, así que el precio final puede variar un poco.",
  "pm.body2": "Uno de nuestros especialistas te confirmará el total exacto por el medio que elijas (mensaje de texto o correo) antes de tu cita, sin sorpresas.",
  "pm.ack": "Entiendo y quiero continuar", "pm.back": "Atrás", "pm.go": "Continuar",
  "faq.meta": "Preguntas", "faq.title": "PREGUNTAS FRECUENTES",
  "faq.q1": "¿De verdad van a mi casa?", "faq.a1": "Sí. Somos 100% móviles en Midland, Odessa y alrededores — tu cochera, el estacionamiento de tu trabajo, hasta un RV park.",
  "faq.q2": "¿Cuánto dura?", "faq.a2": "Le reiniciamos la vida a tus faros: les quitamos todo lo amarillo y la oxidación, y la protección cerámica dura hasta 3 años. Después envejecen de forma normal con el tiempo.",
  "faq.q3": "¿Cómo funciona el depósito?", "faq.a3": "El depósito aparta tu horario y se descuenta de tu total. El resto lo pagas cuando terminamos.",
  "faq.q4": "¿Puedo cambiar mi cita?", "faq.a4": "Claro. Usa el enlace de tu mensaje de confirmación o mándanos mensaje al menos 24 horas antes.",
  "faq.q5": "Do you speak English?", "faq.a5": "Yes! We serve customers in English and Spanish.",
  "foot.contact": "Contacto", "foot.area": "Zona de servicio", "foot.surr": "y alrededores", "foot.follow": "Síguenos", "foot.owner": "Equipo", "foot.panel": "Acceso al panel", "foot.privacy": "Privacidad y Términos",
  "foot.proto": "Hecho por Fadex Labs",
};
const EN = {}; // filled from the HTML defaults
const DONE = {
  en: {
    pending: ["…", "Confirming your payment…", "This takes a few seconds. Please don't close this page."],
    slow: ["⏳", "Almost there", "Your payment is still being confirmed. You'll get your confirmation as soon as it clears — no need to pay again."],
    review: ["✓", "We received your payment", "Someone grabbed that time just before you. We'll contact you right away to pick a new one."],
    expired: "Your reserved time expired before payment. Please pick a time again.",
    failed: "The payment didn't go through. Please try again or use another method.",
    link: "This booking link is no longer valid.",
  },
  es: {
    pending: ["…", "Confirmando tu pago…", "Tarda unos segundos. No cierres esta página."],
    slow: ["⏳", "Ya casi", "Tu pago se sigue confirmando. Te llegará la confirmación en cuanto se acredite; no necesitas pagar otra vez."],
    review: ["✓", "Recibimos tu pago", "Alguien tomó ese horario justo antes que tú. Te contactamos de inmediato para elegir otro."],
    expired: "El tiempo para pagar tu horario expiró. Elige un horario de nuevo.",
    failed: "El pago no se completó. Inténtalo de nuevo o usa otro método.",
    link: "Este link de reserva ya no es válido.",
  },
};
const T = {
  en: {
    vehicle: { car: "Car", suv: "SUV", truck: "Truck" }, fog: "Fog lights", deposit: "Deposit due now", balance: "Due after service", service: "Headlight restoration",
    date: "Date", time: "Time", where: "Location", total: "Est. total",
    err1: "Pick your vehicle type to continue.", err2: "Pick a day and a time.", err3: "Please fill in name, phone and address.", err4: "Enter a valid test card number.",
    errEmail: "Enter your email to get your confirmation by email.", chApp: { sms: "Messages", email: "Mail" },
    pay: (d) => `Pay $${d} deposit`, done: (b) => `See you ${b.dateLong} at ${b.time} in ${b.city}. We sent your confirmation and a reminder will go out the day before.`,
    sms: (b) => `Luminosa: Hi ${b.first}! Your headlight restoration is booked for ${b.dateShort} at ${b.time}. Deposit $${b.deposit} received. Reply C to confirm or R to reschedule.`,
    wa: (b) => `✅ Booking ${b.code} confirmed. ${b.vehicleLabel} · ${b.address}. We'll text you when we're on our way 🚗💡`,
    rem: (b) => `Reminder: tomorrow ${b.time} — Luminosa will be at ${b.address}.`,
    now: "now", tomorrow: "Tomorrow", newBooking: "New booking", confirmed: "Confirmed", pending: "Pending", completed: "Completed",
    confirm: "Confirm", complete: "Mark done", call: "Call", paid: "deposit paid",
    k1: "This week", k2: "Deposits collected", k3: "Pending to confirm", k4: "Est. revenue",
  },
  es: {
    vehicle: { car: "Auto", suv: "SUV", truck: "Troca" }, fog: "Faros de niebla", deposit: "Depósito a pagar hoy", balance: "Resto al terminar", service: "Restauración de faros",
    date: "Fecha", time: "Hora", where: "Lugar", total: "Total est.",
    err1: "Elige el tipo de vehículo para continuar.", err2: "Elige un día y una hora.", err3: "Completa nombre, teléfono y dirección.", err4: "Ingresa un número de tarjeta de prueba válido.",
    errEmail: "Escribe tu correo para recibir la confirmación por correo.", chApp: { sms: "Mensajes", email: "Correo" },
    pay: (d) => `Pagar depósito de $${d}`, done: (b) => `Te vemos el ${b.dateLong} a las ${b.time} en ${b.city}. Ya te enviamos la confirmación y un día antes te llega un recordatorio.`,
    sms: (b) => `Luminosa: ¡Hola ${b.first}! Tu restauración de faros quedó para el ${b.dateShort} a las ${b.time}. Recibimos tu depósito de $${b.deposit}. Responde C para confirmar o R para cambiar.`,
    wa: (b) => `✅ Reserva ${b.code} confirmada. ${b.vehicleLabel} · ${b.address}. Te avisamos cuando vayamos en camino 🚗💡`,
    rem: (b) => `Recordatorio: mañana ${b.time} — Luminosa llega a ${b.address}.`,
    now: "ahora", tomorrow: "Mañana", newBooking: "Nueva cita", confirmed: "Confirmada", pending: "Pendiente", completed: "Terminada",
    confirm: "Confirmar", complete: "Terminada", call: "Llamar", paid: "depósito pagado",
    k1: "Esta semana", k2: "Depósitos cobrados", k3: "Por confirmar", k4: "Ingreso est.",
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
  renderReels(); renderGallery(); renderDays(); renderSlots(); updateFoot(); renderSummary();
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
  if (gl) import("./garage3d.js?v=5").catch((er) => console.error("garage3d:", er));
}, { rootMargin: "600px 0px" }).observe(garage);

/* ---------------- before / after: 3D headlight, photo slider as fallback ---------------- */
const ba = document.getElementById("ba");
ba.querySelector("input").addEventListener("input", (e) => ba.style.setProperty("--pos", e.target.value + "%"));
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return;
  io.disconnect();
  let gl = null;
  try { gl = document.createElement("canvas").getContext("webgl2"); } catch {}
  if (gl) import("./compare3d.js?v=3").catch((er) => console.error("compare3d:", er));
}, { rootMargin: "400px 0px" }).observe(ba);

/* ---------------- photos + videos (managed from the panel → Galería) ---------------- */
// Until the business uploads videos, the reels show the Instagram thumbnails and link to the profile.
const IG = "https://www.instagram.com/luminosaheadlights";
const REELS = [
  { img: "work-1.jpg", en: "10-second restoration", es: "Restauración en 10 segundos", place: "Midland, TX" },
  { img: "work-2.jpg", en: "He saved $1,500 on headlights", es: "Se ahorró $1,500 en faros", place: "Midland, TX" },
  { img: "work-3.jpg", en: "Craziest truck transformation", es: "La transformación más loca", place: "Midland, TX" },
  { img: "work-4.jpg", en: "Backyard restoration", es: "Restauración a domicilio", place: "West Odessa" },
  { img: "work-5.jpg", en: "Fog lights at an RV park", es: "Faros de niebla en un RV park", place: "Midland, TX" },
  { img: "work-6.jpg", en: "On site at Midland Memorial", es: "En el Midland Memorial", place: "Midland, TX" },
  { img: "work-7.jpg", en: "Chevy, good as new", es: "Chevy como nueva", place: "Midland, TX" },
  { img: "work-8.jpg", en: "Nissan GT-R", es: "Nissan GT-R", place: "Midland, TX" },
].map((r) => ({ poster: `assets/work/${r.img}`, captionEn: r.en, captionEs: r.es, place: r.place }));
let VIDEOS = [], PHOTOS = [], galShown = 8;
const cap = (m) => (lang === "es" ? m.captionEs || m.captionEn : m.captionEn || m.captionEs) || "";
const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const reels = document.getElementById("reels");
function renderReels() {
  const list = VIDEOS.length ? VIDEOS : REELS;
  document.getElementById("wTotal").textContent = String(list.length).padStart(2, "0");
  reels.innerHTML = list.map((r, i) => {
    const meta = `<span class="reel-play">▶</span><div class="reel-meta"><span>${esc(r.place)}</span><b>${esc(cap(r))}</b></div>`;
    const img = r.poster ? `<img src="${esc(r.poster)}" alt="${esc(cap(r))}" loading="lazy">` : "";
    return VIDEOS.length
      ? `<button class="reel" data-v="${i}" aria-label="${esc(cap(r) || "Play video")}">${img}${meta}</button>`
      : `<a class="reel" href="${IG}" target="_blank" rel="noopener">${img}${meta}</a>`;
  }).join("");
}
// play in place; only one video at a time
reels.addEventListener("click", (e) => {
  const btn = e.target.closest("button.reel");
  if (!btn) return;
  reels.querySelectorAll("video").forEach((v) => v.pause());
  const v = VIDEOS[+btn.dataset.v];
  const el = document.createElement("div");
  el.className = "reel playing";
  el.innerHTML = `<video src="${esc(v.url)}" ${v.poster ? `poster="${esc(v.poster)}"` : ""} controls playsinline autoplay preload="auto"></video>`;
  btn.replaceWith(el);
  el.querySelector("video").addEventListener("play", (ev) => reels.querySelectorAll("video").forEach((o) => o !== ev.target && o.pause()));
});
const wc = document.getElementById("wc");
function reelStep(dir) { const w = reels.querySelector(".reel").offsetWidth + 18; reels.scrollBy({ left: dir * w, behavior: "smooth" }); }
document.getElementById("wprev").onclick = () => reelStep(-1);
document.getElementById("wnext").onclick = () => reelStep(1);
reels.addEventListener("scroll", () => {
  const w = reels.querySelector(".reel").offsetWidth + 18;
  wc.textContent = String(Math.min(reels.children.length, Math.round(reels.scrollLeft / w) + 1)).padStart(2, "0");
}, { passive: true });

const gal = document.getElementById("gallery"), galGrid = document.getElementById("galGrid"), galMore = document.getElementById("galMore");
function renderGallery() {
  gal.hidden = !PHOTOS.length;
  galGrid.innerHTML = PHOTOS.slice(0, galShown).map((p, i) => `
    <button class="gal-item" data-p="${i}" style="aspect-ratio:${p.width && p.height ? `${p.width}/${p.height}` : "4/3"}">
      <img src="${esc(p.poster || p.url)}" alt="${esc(cap(p) || "Before and after")}" loading="lazy">
      ${cap(p) || p.place ? `<span class="gal-cap"><b>${esc(cap(p))}</b>${p.place ? `<small>${esc(p.place)}</small>` : ""}</span>` : ""}
    </button>`).join("");
  galMore.hidden = PHOTOS.length <= galShown;
}
galMore.onclick = () => { galShown += 12; renderGallery(); };
galGrid.addEventListener("click", (e) => { const b = e.target.closest(".gal-item"); if (b) openLb(+b.dataset.p); });

/* photo viewer */
const lb = document.getElementById("lb");
let lbAt = 0, lbFocus = null;
function showLb(i) {
  lbAt = (i + PHOTOS.length) % PHOTOS.length;
  const p = PHOTOS[lbAt];
  document.getElementById("lbImg").src = p.url;
  document.getElementById("lbImg").alt = cap(p);
  document.getElementById("lbCap").textContent = [cap(p), p.place].filter(Boolean).join(" · ");
}
function openLb(i) { lbFocus = document.activeElement; showLb(i); lb.classList.add("open"); lb.setAttribute("aria-hidden", "false"); document.body.style.overflow = "hidden"; document.getElementById("lbClose").focus(); }
function closeLb() { lb.classList.remove("open"); lb.setAttribute("aria-hidden", "true"); document.body.style.overflow = ""; lbFocus?.focus?.(); }
document.getElementById("lbClose").onclick = closeLb;
document.getElementById("lbPrev").onclick = () => showLb(lbAt - 1);
document.getElementById("lbNext").onclick = () => showLb(lbAt + 1);
lb.addEventListener("click", (e) => { if (e.target === lb) closeLb(); });
addEventListener("keydown", (e) => {
  if (!lb.classList.contains("open")) return;
  if (e.key === "Escape") closeLb();
  else if (e.key === "ArrowLeft") showLb(lbAt - 1);
  else if (e.key === "ArrowRight") showLb(lbAt + 1);
});

// section numerals follow what's actually on the page (the photo section hides until there are photos)
function numberSections() {
  const R = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  document.querySelectorAll("main > .section:not([hidden]) .numeral").forEach((n, i) => (n.textContent = R[i]));
}
async function loadMedia() {
  try {
    const m = await fetch("/api/public/media").then((r) => (r.ok ? r.json() : null));
    if (m) { VIDEOS = m.videos; PHOTOS = m.photos; }
  } catch { /* API offline: Instagram thumbnails, no photo section */ }
  renderReels(); renderGallery(); numberSections();
}

/* ---------------- booking (live: /api/public) ---------------- */
let step = 1, lastBooking = null;
const S = { veh: null, fog: false, day: null, time: null, bookingId: null, code: null, slots: [], slotsDay: null, priceAck: false };
const $ = (id) => document.getElementById(id);
const err = $("bkErr");
let PUB = null; // tenant config from the API: prices, deposit, payment providers

async function apiCall(path, body) {
  const r = await fetch(`/api/public${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}

// Prices/deposit come from the admin panel; the static CONFIG stays as a fallback so the page never breaks.
async function loadPublicConfig() {
  try {
    PUB = await apiCall("/config");
    PUB.services.forEach((s) => { if (s.isAddon && s.key === "fog") CONFIG.fogAddon = s.priceCents / 100; else if (!s.isAddon) CONFIG.prices[s.key] = s.priceCents / 100; });
    CONFIG.deposit = PUB.depositCents / 100;
    document.querySelectorAll("#vehPick input[name=veh]").forEach((r) => { const em = r.parentElement.querySelector("em"); if (em && CONFIG.prices[r.value] != null) em.textContent = "$" + CONFIG.prices[r.value]; });
    const fogEm = $("addFog").parentElement.querySelector("em"); if (fogEm) fogEm.textContent = "+$" + CONFIG.fogAddon;
    if (PUB.cities?.length) $("cCity").innerHTML = PUB.cities.map((c) => `<option>${c}</option>`).join("") + `<option data-i18n="bk.other">${lang === "es" ? "Otra" : "Other"}</option>`;
    renderDays(); updateFoot();
  } catch { /* API offline: keep static prices, booking will show an error on submit */ }
}

// picking a vehicle is the decision: show the price note once, then go straight to the calendar
function afterVehicle() { if (!S.priceAck) openPriceModal(); else goStep(2); }
document.querySelectorAll("[data-book]").forEach((b) => b.addEventListener("click", () => {
  const r = document.querySelector(`input[name=veh][value=${b.dataset.book}]`); r.checked = true; S.veh = r.value;
  goStep(1); updateFoot(); $("book").scrollIntoView({ behavior: "smooth" });
  setTimeout(afterVehicle, 500);
}));
document.querySelectorAll("input[name=veh]").forEach((r) => r.addEventListener("change", () => { S.veh = r.value; resetHold(); updateFoot(); }));
document.querySelectorAll("#vehPick label").forEach((l) => l.addEventListener("click", () => setTimeout(() => { if (S.veh && step === 1) afterVehicle(); }, 120)));
$("addFog").addEventListener("change", (e) => { S.fog = e.target.checked; resetHold(); updateFoot(); });

const total = () => (S.veh ? CONFIG.prices[S.veh] + (S.fog ? CONFIG.fogAddon : 0) : 0);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const label12 = (hm) => { let [h, m] = hm.split(":").map(Number); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return `${h}:${String(m).padStart(2, "0")} ${ap}`; };
// changing anything that affects price/slot after a hold was created means a new booking
function resetHold() { if (S.bookingId) S.prevHold = S.bookingId; S.bookingId = null; S.code = null; payMounted = false; }

function nextDays() {
  const out = []; const d = new Date(); d.setHours(0, 0, 0, 0);
  for (let i = 1; i <= (PUB?.bookingWindowDays ?? 21); i++) { const x = new Date(d); x.setDate(d.getDate() + i); out.push(x); }
  return out;
}
function renderDays() {
  const days = nextDays();
  // closedDates = weekly days off + owner time off (from the admin panel); weekday rule is the offline fallback
  const isClosed = (d) => PUB?.closedDates ? PUB.closedDates.includes(ymd(d)) : (PUB?.closedWeekdays ?? [0]).includes(d.getDay());
  $("calMonth").textContent = days[0].toLocaleDateString(locale(), { month: "long", year: "numeric" });
  if (PUB) { // closed-days hint follows the weekly schedule (runs after applyLang, so it survives language switches)
    const names = (PUB.closedWeekdays ?? []).map((w) => new Date(2026, 0, 4 + w).toLocaleDateString(locale(), { weekday: "long" }));
    const hint = document.querySelector('[data-i18n="bk.closed"]');
    if (hint) hint.textContent = names.length ? (lang === "es" ? "Cerrado: " : "Closed: ") + names.join(", ") : "";
  }
  $("days").innerHTML = days.map((d) => {
    const on = S.day && d.getTime() === S.day.getTime();
    return `<button class="day${on ? " on" : ""}" data-t="${d.getTime()}" ${isClosed(d) ? "disabled" : ""}>
      <small>${d.toLocaleDateString(locale(), { weekday: "short" })}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString(locale(), { month: "short" })}</small></button>`;
  }).join("");
  $("days").querySelectorAll(".day").forEach((b) => b.onclick = () => { S.day = new Date(+b.dataset.t); S.time = null; resetHold(); renderDays(); loadSlots(); });
  $("slotsQ").hidden = !S.day;
}
async function loadSlots() {
  if (!S.day) return;
  const day = ymd(S.day);
  $("slots").innerHTML = `<p class="muted small">…</p>`;
  try { S.slots = (await apiCall(`/availability?date=${day}`)).slots; S.slotsDay = day; }
  catch (e) { S.slots = []; $("slots").innerHTML = `<p class="muted small">${e.message}</p>`; return; }
  renderSlots();
}
function renderSlots() {
  if (!S.day || S.slotsDay !== ymd(S.day)) return;
  if (!S.slots.length) { $("slots").innerHTML = `<p class="muted small">${lang === "es" ? "No hay horarios este día." : "No times available this day."}</p>`; return; }
  $("slots").innerHTML = S.slots.map((s) =>
    `<button class="slot${S.time === s.time ? " on" : ""}" ${s.available ? "" : "disabled"} data-h="${s.time}">${label12(s.time)}</button>`).join("");
  $("slots").querySelectorAll(".slot").forEach((b) => b.onclick = () => { S.time = b.dataset.h; resetHold(); renderSlots(); setTimeout(() => step === 2 && goStep(3), 180); });
}

function val(id) { return $(id).value.trim(); }
const channel = () => document.querySelector("input[name=chan]:checked")?.value ?? "sms";
// email is optional unless that's where the confirmation should go
function syncChannel() { $("cEmailOpt").hidden = channel() === "email"; }
document.querySelectorAll("input[name=chan]").forEach((r) => r.addEventListener("change", () => { syncChannel(); resetHold(); }));
function mark(id, bad) { $(id).classList.toggle("bad", bad); return !bad; }
function validate() {
  err.textContent = "";
  if (step === 1 && !S.veh) return (err.textContent = t().err1), false;
  if (step === 2 && !(S.day && S.time)) return (err.textContent = t().err2), false;
  if (step === 3) {
    const ok = [mark("cName", !val("cName")), mark("cPhone", val("cPhone").replace(/\D/g, "").length < 10), mark("cAddr", !val("cAddr"))].every(Boolean);
    if (!ok) return (err.textContent = t().err3), false;
    const needEmail = channel() === "email" || val("cEmail");
    if (!mark("cEmail", needEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val("cEmail")))) return (err.textContent = t().errEmail), false;
    if (!$("cTerms").checked) return (err.textContent = lang === "es" ? ES["bk.termsErr"] : "Please accept the Privacy Policy & Terms to continue."), false;
  }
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
  next.style.display = step === 4 && !stripeReady ? "none" : "";
  next.disabled = step === 3 && !$("cTerms").checked; // booking needs the privacy policy & terms accepted
  if (step === 4) next.textContent = t().pay(CONFIG.deposit);
  else next.textContent = lang === "es" ? ES["bk.next"] : EN["bk.next"] || "Continue";
}
function renderSummary() {
  if (!S.veh) return;
  const rows = [
    [t().service, `${t().vehicle[S.veh]} · $${CONFIG.prices[S.veh]}`],
    S.fog ? [t().fog, `+$${CONFIG.fogAddon}`] : null,
    S.day ? [t().date, `${S.day.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" })}, ${label12(S.time)}`] : null,
    val("cAddr") ? [t().where, `${val("cAddr")}, ${val("cCity")}`] : null,
    [t().total, `$${total()}`],
    [t().balance, `$${total() - CONFIG.deposit}`],
  ].filter(Boolean);
  $("summary").innerHTML = rows.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("") +
    `<div class="row big"><span>${t().deposit}</span><span>$${CONFIG.deposit}</span></div>`;
}

$("bkNext").onclick = async () => {
  if (!validate()) return;
  if (step === 1 && !S.priceAck) return openPriceModal();
  if (step === 4) return payWithStripe();
  if (step === 3) {
    const btn = $("bkNext"); btn.disabled = true;
    try { await createHold(); } catch (e) { err.textContent = e.message; btn.disabled = false; return; }
    btn.disabled = false;
    goStep(4); mountPayments();
    return;
  }
  goStep(step + 1);
};
$("bkBack").onclick = () => { err.textContent = ""; goStep(step - 1); };

/* ---- price disclaimer (once per booking, after picking the vehicle) ---- */
const pm = $("priceModal");
let pmReturnFocus = null;
function openPriceModal() {
  $("pmVeh").textContent = `${t().vehicle[S.veh]}${S.fog ? " + " + t().fog : ""} · ${lang === "es" ? "desde" : "from"} $${total()}`;
  $("pmAck").checked = false; $("pmGo").disabled = true;
  pmReturnFocus = document.activeElement;
  pm.classList.add("open"); pm.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  setTimeout(() => $("pmAck").focus(), 50);
}
function closePriceModal() {
  pm.classList.remove("open"); pm.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  pmReturnFocus?.focus?.();
}
$("pmAck").addEventListener("change", (e) => { $("pmGo").disabled = !e.target.checked; });
$("pmGo").onclick = () => { if (!$("pmAck").checked) return; S.priceAck = true; closePriceModal(); goStep(2); };
$("pmBack").onclick = closePriceModal;
pm.addEventListener("click", (e) => { if (e.target === pm) closePriceModal(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && pm.classList.contains("open")) closePriceModal(); });
["cName", "cPhone", "cEmail", "cAddr", "cCity", "cNotes", "vCar", "cOptIn"].forEach((id) => $(id).addEventListener("change", resetHold));
$("cTerms").addEventListener("change", updateFoot);

/** Reserve the slot (unpaid hold) — the deposit then confirms it. */
async function createHold() {
  if (S.bookingId) return;
  const b = await apiCall("/bookings", {
    service: S.veh, addons: S.fog ? ["fog"] : [], date: ymd(S.day), time: S.time,
    name: val("cName"), phone: val("cPhone"), email: val("cEmail"), address: val("cAddr"), city: val("cCity"), notes: val("cNotes"),
    vehicle: val("vCar"), lang, marketingOptIn: $("cOptIn").checked, acceptTerms: $("cTerms").checked, channel: channel(),
    ...(S.prevHold ? { replaceHold: S.prevHold } : {}),
  });
  S.bookingId = b.id; S.code = b.code; S.prevHold = null; CONFIG.deposit = b.depositCents / 100;
}

/* ---- payments: Stripe Payment Element (card, Apple Pay, Google Pay, Link, Cash App Pay) + PayPal/Venmo ---- */
let stripe = null, elements = null, stripeReady = false, payMounted = false;
const loadScript = (src, attrs = {}) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement("script"); s.src = src; Object.assign(s.dataset, attrs); s.onload = res; s.onerror = rej; document.head.appendChild(s);
});

async function mountPayments() {
  if (payMounted) return;
  payMounted = true; stripeReady = false; updateFoot();
  $("stripeEl").innerHTML = ""; $("paypalEl").innerHTML = "";
  const p = PUB?.payments ?? {};
  $("payOr").style.display = p.stripe && p.paypal ? "" : "none";
  if (!p.stripe && !p.paypal) { err.textContent = lang === "es" ? "Los pagos en línea aún no están activos. Llámanos para agendar." : "Online payments aren't active yet. Please call us to book."; return; }

  if (p.stripe) {
    try {
      await loadScript("https://js.stripe.com/v3/");
      const { clientSecret } = await apiCall(`/bookings/${S.bookingId}/stripe`, {});
      stripe = Stripe(p.stripe.publishableKey, { stripeAccount: p.stripe.accountId });
      elements = stripe.elements({
        clientSecret, locale: lang,
        appearance: { theme: "night", variables: { colorPrimary: "#ffb12b", colorBackground: "#141416", borderRadius: "10px", fontFamily: "Archivo, system-ui, sans-serif" } },
      });
      const pe = elements.create("payment", { layout: "tabs", defaultValues: { billingDetails: { name: val("cName"), email: val("cEmail"), phone: val("cPhone") } } });
      pe.on("ready", () => { stripeReady = true; updateFoot(); });
      pe.mount("#stripeEl");
    } catch (e) { err.textContent = e.message; }
  }
  if (p.paypal) {
    try {
      await loadScript(`https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(p.paypal.clientId)}&currency=USD&intent=capture&components=buttons&enable-funding=venmo&disable-funding=card,paylater`);
      paypal.Buttons({
        style: { layout: "vertical", color: "gold", shape: "pill", label: "pay", height: 44 },
        createOrder: async () => (await apiCall(`/bookings/${S.bookingId}/paypal/order`, {})).orderId,
        onApprove: async (data) => { await apiCall(`/bookings/${S.bookingId}/paypal/capture`, { orderId: data.orderID }); finish(); },
        onError: () => { err.textContent = lang === "es" ? "PayPal no pudo completar el pago." : "PayPal couldn't complete the payment."; },
      }).render("#paypalEl");
    } catch { $("paypalEl").innerHTML = ""; }
  }
}

async function payWithStripe() {
  if (!stripe || !elements) return;
  const btn = $("bkNext"); btn.disabled = true; btn.textContent = "…"; err.textContent = "";
  const returnUrl = `${location.origin}${location.pathname}?booking=${S.bookingId}#book`;
  const { error } = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url: returnUrl } });
  btn.disabled = false; updateFoot();
  if (error) { err.textContent = error.message; return; }
  finish();
}

/** Step 5 only says "booked" once the payment is actually confirmed (webhook), never before. */
function setDone(state) {
  const d = DONE[lang][state];
  $("doneIcon").textContent = d[0];
  $("doneTitle").textContent = d[1];
  $("doneText").textContent = d[2];
  document.querySelector(".done").classList.toggle("waiting", state !== "ok");
}
async function finish(bookingId = S.bookingId) {
  goStep(5); setDone("pending");
  $("doneCode").textContent = S.code ?? "…";
  for (let i = 0; i < 40; i++) {
    let s = null;
    try { s = await apiCall(`/bookings/${bookingId}/status`); } catch {}
    if (s) {
      $("doneCode").textContent = s.code;
      if (s.alert) { setDone("review"); resetHold(); return; }
      if (s.status !== "PENDING_PAYMENT" && s.status !== "CANCELLED") {
        const info = await apiCall(`/bookings/${bookingId}/summary`).catch(() => null);
        const b = {
          code: s.code, day: info ? new Date(`${info.date}T12:00`).getTime() : S.day?.getTime(), time: info ? label12(info.time) : S.time ? label12(S.time) : "",
          city: info?.city ?? val("cCity"), address: info?.address ?? val("cAddr"), first: info?.firstName ?? val("cName").split(" ")[0],
          veh: info?.service ?? S.veh, fog: info ? info.addons.includes("fog") : S.fog, car: val("vCar"), deposit: CONFIG.deposit,
        };
        lastBooking = b; renderDone(b);
        document.querySelector(".done").classList.remove("waiting");
        resetHold(); S.prevHold = null; return;
      }
    }
    await new Promise((r) => setTimeout(r, i < 10 ? 1500 : 3000));
  }
  setDone("slow");
}

/** Open an existing unpaid booking at the payment step (deposit link sent from the panel, or back from a failed redirect). */
async function resumeBooking(id, message) {
  let s;
  try { s = await apiCall(`/bookings/${id}/summary`); } catch { err.textContent = DONE[lang].link; return; }
  if (s.status !== "PENDING_PAYMENT" || s.paid) return finish(id);
  if (s.expired) { goStep(1); err.textContent = DONE[lang].expired; return; }
  if (s.lang && s.lang !== lang) { lang = s.lang; store.set("lum_lang", lang); applyLang(); }
  Object.assign(S, { veh: s.service, fog: s.addons.includes("fog"), day: new Date(`${s.date}T00:00`), time: s.time, bookingId: s.id, code: s.code, priceAck: true });
  const r = document.querySelector(`input[name=veh][value=${s.service}]`); if (r) r.checked = true;
  $("addFog").checked = S.fog; $("cAddr").value = s.address; if (s.city) $("cCity").value = s.city; $("cName").value = s.firstName;
  CONFIG.deposit = s.depositCents / 100;
  goStep(4); mountPayments();
  if (message) err.textContent = message;
  $("book").scrollIntoView();
}

/** One-year follow-up link: same customer, details pre-filled, just pick a time. */
async function prefillRebook(token) {
  let c;
  try { c = await apiCall(`/rebook?token=${encodeURIComponent(token)}`); } catch { return; }
  if (c.lang && c.lang !== lang) { lang = c.lang; store.set("lum_lang", lang); applyLang(); }
  $("cName").value = c.name ?? ""; $("cPhone").value = c.phone ?? ""; $("cEmail").value = c.email ?? "";
  $("cAddr").value = c.address ?? ""; if (c.city) $("cCity").value = c.city; $("vCar").value = c.vehicle ?? "";
  const r = c.service && document.querySelector(`input[name=veh][value=${c.service}]`);
  $("book").scrollIntoView();
  if (r) { r.checked = true; S.veh = c.service; updateFoot(); setTimeout(afterVehicle, 400); }
}

// deep links: ?pay=<id> (deposit link), ?booking=<id>&redirect_status=… (back from Cash App / 3-D Secure), ?rebook=<token>
{
  const q = new URLSearchParams(location.search);
  const clean = () => history.replaceState(null, "", location.pathname + "#book");
  if (q.get("pay")) { clean(); setTimeout(() => resumeBooking(q.get("pay")), 300); }
  else if (q.get("booking")) {
    clean();
    const failed = q.get("redirect_status") === "failed";
    setTimeout(() => failed ? resumeBooking(q.get("booking"), DONE[lang].failed) : finish(q.get("booking")), 300);
  } else if (q.get("rebook")) { clean(); setTimeout(() => prefillRebook(q.get("rebook")), 600); }
}

function enrich(b) {
  const d = new Date(b.day ?? Date.now());
  return { ...b,
    dateLong: d.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" }),
    dateShort: d.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric" }),
    vehicleLabel: (t().vehicle[b.veh] ?? "") + (b.car ? ` (${b.car})` : "") + (b.fog ? ` + ${t().fog}` : ""),
  };
}
function renderDone(raw) {
  const b = enrich(raw);
  $("doneText").textContent = raw.day ? t().done(b) : (lang === "es" ? "Recibimos tu pago. Ya te enviamos la confirmación." : "Payment received. We sent your confirmation.");
  $("doneCode").textContent = b.code;
  setCalLink(raw);
  $("phTime").textContent = new Date().toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
  const n = [
    ["notif1", t().chApp[channel()], t().now, "Luminosa Headlights", t().wa(b)],
    ["notif3", t().chApp[channel()], t().tomorrow, "Luminosa Headlights", t().rem(b)],
  ];
  $("notif2").style.display = "none";
  n.forEach(([id, app, when, who, msg], i) => {
    const el = $(id); el.classList.remove("show");
    el.innerHTML = `<div class="ap"><span>${app}</span><span>${when}</span></div><b>${who}</b>${msg}`;
    setTimeout(() => el.classList.add("show"), 500 + i * 900);
  });
}
$("againBtn").onclick = () => {
  Object.assign(S, { veh: null, fog: false, day: null, time: null, slots: [], slotsDay: null, priceAck: false }); resetHold();
  document.querySelectorAll("input[name=veh]").forEach((r) => (r.checked = false));
  $("addFog").checked = false; $("vCar").value = ""; $("cOptIn").checked = false; $("cTerms").checked = false;
  $("slots").innerHTML = ""; renderDays(); goStep(1);
  $("slotsQ").hidden = true;
};
function setCalLink(b) {
  if (!b?.day || !b.time) return;
  const [hm, ap] = b.time.split(" "); let [h, m] = hm.split(":").map(Number); if (ap === "PM" && h !== 12) h += 12; if (ap === "AM" && h === 12) h = 0;
  const s = new Date(b.day); s.setHours(h, m); const e = new Date(s.getTime() + 75 * 60000);
  const f = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const q = new URLSearchParams({
    action: "TEMPLATE", text: `Luminosa — Headlight restoration (${b.code})`, dates: `${f(s)}/${f(e)}`,
    location: `${b.address}, ${b.city}, TX`, details: `Call ${CONFIG.phone} to reschedule.`,
  });
  $("icsBtn").href = "https://calendar.google.com/calendar/render?" + q.toString();
}

let toastT;
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 3200); }

/* ---------------- init ---------------- */
applyLang();
syncChannel();
loadPublicConfig();
loadMedia();
goStep(1);
