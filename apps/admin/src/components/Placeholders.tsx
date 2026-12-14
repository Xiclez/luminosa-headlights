/** Data fields a message can include. Stored as {{key}}; shown in the editor as draggable cards/chips. */
export type Field = { key: string; label: string; icon: string; en: string; es: string };

export const BOOKING_FIELDS: Field[] = [
  { key: "first", label: "Nombre", icon: "👤", en: "Ana", es: "Ana" },
  { key: "name", label: "Nombre completo", icon: "🪪", en: "Ana Gutiérrez", es: "Ana Gutiérrez" },
  { key: "date", label: "Fecha", icon: "📅", en: "Saturday, December 14", es: "sábado, 14 de diciembre" },
  { key: "time", label: "Hora", icon: "🕐", en: "10:30 AM", es: "10:30 a.m." },
  { key: "address", label: "Dirección", icon: "📍", en: "1408 N Grandview Ave, Odessa", es: "1408 N Grandview Ave, Odessa" },
  { key: "vehicle", label: "Vehículo", icon: "🚗", en: "SUVs · 2016 Honda CR-V", es: "SUVs · 2016 Honda CR-V" },
  { key: "code", label: "Código de cita", icon: "🔖", en: "LUM-7K3Q9", es: "LUM-7K3Q9" },
  { key: "total", label: "Total", icon: "💵", en: "$139", es: "$139" },
  { key: "paid", label: "Pagado", icon: "✅", en: "$25", es: "$25" },
  { key: "balance", label: "Saldo pendiente", icon: "⏳", en: "$114", es: "$114" },
  { key: "lines", label: "Detalle del servicio", icon: "🧾", en: "• SUVs — $99\n• Fog light restoration — $40", es: "• SUVs — $99\n• Restauración de faros de niebla — $40" },
  { key: "business", label: "Nombre del negocio", icon: "🏪", en: "Luminosa Headlight Restoration", es: "Luminosa Headlight Restoration" },
  { key: "deposit", label: "Depósito", icon: "🔒", en: "$25", es: "$25" },
  { key: "payLink", label: "Link de pago", icon: "💳", en: "luminosa.com/pay/…", es: "luminosa.com/pay/…" },
  { key: "reviewLink", label: "Link de reseña", icon: "⭐", en: "g.page/r/luminosa", es: "g.page/r/luminosa" },
  { key: "rebookLink", label: "Link para reagendar", icon: "🔁", en: "luminosa.com/rebook/…", es: "luminosa.com/rebook/…" },
];
export const CUSTOMER_FIELDS = BOOKING_FIELDS.filter((f) => f.key === "first" || f.key === "name");

/** What the customer would receive, with sample data. */
export const preview = (raw: string, fields: Field[], lang: "en" | "es") =>
  raw.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => fields.find((f) => f.key === k)?.[lang] ?? m);

/** Readable one-line version for lists: {{first}} → Nombre */
export const readable = (raw: string, fields: Field[]) =>
  raw.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => { const f = fields.find((x) => x.key === k); return f ? `«${f.label}»` : m; });
