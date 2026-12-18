/** Zona horaria operativa de TecnoQuito (America/Bogota = UTC−5, sin horario de verano). */
export const APP_TIMEZONE = "America/Bogota";
/** Etiqueta pública: no mostrar “Bogotá”, sino el offset UTC. */
export const APP_UTC_OFFSET_LABEL = "UTC−5";

function partsInBogota(date: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

/** Fecha YYYY-MM-DD en horario Bogotá. */
export function bogotaDateKey(date: Date = new Date()): string {
  const { year, month, day } = partsInBogota(date);
  return `${year}-${month}-${day}`;
}

export function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  // Mediodía UTC-5 aprox. para no cruzar día al sumar.
  const base = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 17, 0, 0));
  base.setUTCDate(base.getUTCDate() + delta);
  return bogotaDateKey(base);
}

/** Suma meses calendario a una fecha AAAA-MM-DD (mismo día cuando es posible). */
export function addMonthsKey(dateKey: string, months: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const base = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 17, 0, 0));
  base.setUTCMonth(base.getUTCMonth() + months);
  return bogotaDateKey(base);
}

export function rentalMinEndKey(startsOn: string): string {
  return addMonthsKey(startsOn, 1);
}

/** Mínimo nuevo vencimiento al renovar (vencido → desde hoy; vigente → después del fin actual). */
export function renewMinEndKey(currentEndsOn: string | null | undefined): string {
  const today = bogotaDateKey();
  if (!currentEndsOn || currentEndsOn < today) return rentalMinEndKey(today);
  return addDaysKey(currentEndsOn, 1);
}

/** Etiqueta de plazo de alquiler: futuro, vigente o vencido (solo después del inicio). */
/** Día civil AAAA-MM-DD → mismo estilo de fecha que `formatBogotaDateTime`, sin hora. */
export function formatBogotaDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(Date.UTC(y, m - 1, d, 17, 0, 0));
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function rentalPeriodLabel(startsOn: string | null | undefined, endsOn: string | null | undefined): string {
  if (!startsOn) return "—";
  const today = bogotaDateKey();
  if (startsOn > today) return `Inicia el ${formatBogotaDateKey(startsOn)}`;
  const end = endsOn
    ? `Hasta ${formatBogotaDateKey(endsOn)}${endsOn < today ? " · Vencido" : ""}`
    : "Sin fecha de finalización";
  return `Inicio ${formatBogotaDateKey(startsOn)} · ${end}`;
}

export function formatBogotaDayLabel(dateKey: string): string {
  const today = bogotaDateKey();
  if (dateKey === today) return "Hoy";
  if (dateKey === addDaysKey(today, 1)) return "Mañana";
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 17, 0, 0));
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

/** Etiqueta larga: "martes, 8 de dic. de 2026" en Bogotá. */
export function formatBogotaFullDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 17, 0, 0));
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatBogotaDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "2-digit",
  }).format(date);
}

export function formatBogotaDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** ISO → `dd/mm/aaaa, HH:mm` en horario Bogotá. */
export function formatBogotaDateTimeSlash(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const { day, month, year, hour, minute } = partsInBogota(date);
  return `${day}/${month}/${year}, ${hour}:${minute}`;
}

/** Clave AAAA-MM-DD → `dd/mm/aaaa`. */
export function formatBogotaDateKeySlash(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const day = String(d).padStart(2, "0");
  const month = String(m).padStart(2, "0");
  return `${day}/${month}/${y}`;
}

export function formatBogotaTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    // scheduled_at puede ser "YYYY-MM-DDTHH:mm:ss" sin Z → interpretar como Bogotá local.
    const match = String(iso).match(/T(\d{2}):(\d{2})/);
    if (match) return `${match[1]}:${match[2]}`;
    return null;
  }
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function dateKeyFromIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const raw = String(iso);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw) && !raw.includes("Z") && !/[+-]\d{2}:\d{2}$/.test(raw)) {
    return raw.slice(0, 10);
  }
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) {
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    return null;
  }
  return bogotaDateKey(new Date(parsed));
}
