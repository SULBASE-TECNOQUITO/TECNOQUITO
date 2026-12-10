export type PhoneCountry = {
  id: string;
  name: string;
  dial: string;
  /** Mínimo de dígitos que el usuario debe escribir (formato local). */
  minNational: number;
  /** Máximo de dígitos del número nacional (formato local). */
  maxNational: number;
  /** Ejemplo local típico (placeholder del campo). */
  example: string;
};

/** Ecuador primero; el resto por nombre. */
export const PHONE_COUNTRIES: PhoneCountry[] = [
  { id: "EC", name: "Ecuador", dial: "593", minNational: 9, maxNational: 10, example: "0987654321" },
  { id: "AR", name: "Argentina", dial: "54", minNational: 10, maxNational: 12, example: "91123456789" },
  { id: "BO", name: "Bolivia", dial: "591", minNational: 8, maxNational: 8, example: "71234567" },
  { id: "BR", name: "Brasil", dial: "55", minNational: 10, maxNational: 11, example: "11987654321" },
  { id: "CA", name: "Canadá", dial: "1", minNational: 10, maxNational: 10, example: "4165550199" },
  { id: "CL", name: "Chile", dial: "56", minNational: 8, maxNational: 9, example: "912345678" },
  { id: "CO", name: "Colombia", dial: "57", minNational: 10, maxNational: 10, example: "3001234567" },
  { id: "CR", name: "Costa Rica", dial: "506", minNational: 8, maxNational: 8, example: "88881234" },
  { id: "CU", name: "Cuba", dial: "53", minNational: 8, maxNational: 8, example: "51234567" },
  { id: "DO", name: "República Dominicana", dial: "1", minNational: 10, maxNational: 10, example: "8095551234" },
  { id: "ES", name: "España", dial: "34", minNational: 9, maxNational: 9, example: "612345678" },
  { id: "GT", name: "Guatemala", dial: "502", minNational: 8, maxNational: 8, example: "51234567" },
  { id: "HN", name: "Honduras", dial: "504", minNational: 8, maxNational: 8, example: "91234567" },
  { id: "MX", name: "México", dial: "52", minNational: 10, maxNational: 10, example: "5512345678" },
  { id: "NI", name: "Nicaragua", dial: "505", minNational: 8, maxNational: 8, example: "88881234" },
  { id: "PA", name: "Panamá", dial: "507", minNational: 8, maxNational: 8, example: "61234567" },
  { id: "PE", name: "Perú", dial: "51", minNational: 9, maxNational: 9, example: "987654321" },
  { id: "PY", name: "Paraguay", dial: "595", minNational: 9, maxNational: 10, example: "0981123456" },
  { id: "SV", name: "El Salvador", dial: "503", minNational: 8, maxNational: 8, example: "70123456" },
  { id: "US", name: "Estados Unidos", dial: "1", minNational: 10, maxNational: 10, example: "2025550147" },
  { id: "UY", name: "Uruguay", dial: "598", minNational: 8, maxNational: 9, example: "094123456" },
  { id: "VE", name: "Venezuela", dial: "58", minNational: 10, maxNational: 11, example: "04121234567" },
];

export const DEFAULT_PHONE_COUNTRY_ID = "EC";

const byDialLongest = [...PHONE_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

export function phoneCountryById(id: string): PhoneCountry {
  return PHONE_COUNTRIES.find((c) => c.id === id) ?? PHONE_COUNTRIES[0]!;
}

/** Bandera emoji desde ISO-2 (EC → 🇪🇨). */
export function flagEmoji(countryId: string): string {
  const code = countryId.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "🏳️";
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Normaliza el nacional: en EC/CO quita el 0 inicial si viene. */
export function normalizeNational(dial: string, national: string): string {
  const digits = digitsOnly(national);
  if ((dial === "593" || dial === "57") && digits.startsWith("0") && digits.length > 1) {
    return digits.slice(1);
  }
  return digits;
}

export function formatE164(countryId: string, national: string): string | null {
  const country = phoneCountryById(countryId);
  const local = normalizeNational(country.dial, national);
  if (!local) return null;
  return `+${country.dial}${local}`;
}

/** Valida el número local según min/max del país elegido. */
export function validateNationalPhone(countryId: string, national: string): string | null {
  const country = phoneCountryById(countryId);
  const digits = digitsOnly(national);
  if (!digits) return "Ingresa el número de teléfono";
  if (digits.length < country.minNational || digits.length > country.maxNational) {
    if (country.minNational === country.maxNational) {
      return `El teléfono de ${country.name} debe tener ${country.maxNational} dígitos`;
    }
    return `El teléfono de ${country.name} debe tener entre ${country.minNational} y ${country.maxNational} dígitos`;
  }
  return null;
}

function nationalForDisplay(countryId: string, national: string): string {
  // Ecuador: mostrar con 0 inicial si el móvil viene sin él (9XXXXXXXX → 09XXXXXXXX).
  if (countryId === "EC" && national.length === 9 && national.startsWith("9")) {
    return `0${national}`;
  }
  return national;
}

function matchByDial(rest: string): { countryId: string; national: string } | null {
  for (const country of byDialLongest) {
    if (!rest.startsWith(country.dial) || rest.length <= country.dial.length) continue;
    if (country.dial === "1") {
      const usCa = PHONE_COUNTRIES.find((c) => c.id === "US")!;
      return { countryId: usCa.id, national: rest.slice(1) };
    }
    let national = rest.slice(country.dial.length);
    // Quitar 0 de trunk si quedó pegado al código país (5930… / 570…).
    if ((country.dial === "593" || country.dial === "57") && national.startsWith("0")) {
      national = national.slice(1);
    }
    national = national.slice(0, country.maxNational);
    return { countryId: country.id, national: nationalForDisplay(country.id, national) };
  }
  return null;
}

export function parseStoredPhone(raw: string | null | undefined): {
  countryId: string;
  national: string;
} {
  const value = (raw ?? "").trim();
  if (!value) {
    return { countryId: DEFAULT_PHONE_COUNTRY_ID, national: "" };
  }

  const compact = value.replace(/[^\d+]/g, "");
  const digits = digitsOnly(compact);

  if (compact.startsWith("+") || value.startsWith("00")) {
    const rest = compact.startsWith("+") ? digits : digits.replace(/^00/, "");
    const matched = matchByDial(rest);
    if (matched) return matched;
  }

  // Internacional guardado sin "+": 5939… / 519…
  if (digits.length >= 11) {
    const matched = matchByDial(digits);
    if (matched) return matched;
  }

  // Números locales ecuatorianos guardados solo con dígitos (09… / 9…).
  if (digits.length >= 9 && digits.length <= 10) {
    const ec = phoneCountryById("EC");
    const national = digits.slice(0, ec.maxNational);
    return {
      countryId: ec.id,
      national: nationalForDisplay(ec.id, national),
    };
  }

  return {
    countryId: DEFAULT_PHONE_COUNTRY_ID,
    national: digits.slice(0, phoneCountryById(DEFAULT_PHONE_COUNTRY_ID).maxNational),
  };
}

/** Dígitos listos para wa.me / WhatsApp (código país + nacional, sin + ni 0 trunk). */
export function toWhatsAppNumber(raw: string | null | undefined): string | null {
  const parsed = parseStoredPhone(raw);
  const e164 = formatE164(parsed.countryId, parsed.national);
  if (!e164) return null;
  return digitsOnly(e164);
}

export function splitPersonName(full: string): { firstName: string; lastName: string } {
  const trimmed = full.trim().replace(/\s+/g, " ");
  if (!trimmed) return { firstName: "", lastName: "" };
  const space = trimmed.indexOf(" ");
  if (space < 0) return { firstName: trimmed, lastName: "" };
  return { firstName: trimmed.slice(0, space), lastName: trimmed.slice(space + 1) };
}

export function joinPersonName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}
