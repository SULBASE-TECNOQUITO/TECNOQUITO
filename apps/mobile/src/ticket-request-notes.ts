const NOTES_TRAILER_RE =
  /\n\n(?:Preferencia de visita \(solo guía\):|Envío inmediato:)[\s\S]*$/i;

export function splitClientNotes(raw?: string | null): {
  body: string;
  trailer: string;
  clientDay: string | null;
  clientTime: string | null;
} {
  const text = raw?.trim() || "";
  if (!text) return { body: "", trailer: "", clientDay: null, clientTime: null };
  const match = text.match(NOTES_TRAILER_RE);
  if (!match || match.index == null) {
    return { body: text, trailer: "", clientDay: null, clientTime: null };
  }

  const body = text.slice(0, match.index).trim();
  const trailer = match[0].replace(/^\n\n/, "").trim();

  let clientDay: string | null = null;
  let clientTime: string | null = null;
  const prefMatch = trailer.match(/Preferencia de visita \(solo guía\):\s*([^\n.]+)/i);
  if (prefMatch?.[1]) {
    const rawPref = prefMatch[1].trim();
    const timeMatch = rawPref.match(/\b(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)\b/i);
    if (timeMatch?.[1]) {
      clientTime = timeMatch[1].trim();
      const dayPart = rawPref.replace(timeMatch[0], "").trim().replace(/[,\-·]+$/, "").trim();
      if (dayPart) clientDay = dayPart;
    } else if (rawPref) {
      clientDay = rawPref;
    }
  }

  return { body, trailer, clientDay, clientTime };
}

export function joinClientNotes(body: string, trailer: string): string | null {
  const main = body.trim();
  const foot = trailer.trim();
  if (!main && !foot) return null;
  if (!foot) return main || null;
  if (!main) return foot;
  return `${main}\n\n${foot}`;
}

export function parseRequestPhotos(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
  } catch {
    return [];
  }
}