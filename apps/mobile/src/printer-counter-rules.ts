import type { ReturnReceiptDraft } from "./printer-return-receipt-fields";

export const MAX_RECEIPT_PHOTOS = 5;

export type ReturnReceiptMode = "with_report" | "without_report";

export type LastCounterReadings = {
  counter_bn: number | null;
  counter_color: number | null;
};

export function parsedCounter(value: string): number | null {
  const digits = value.replace(/\D/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}

export function counterRegression(
  draft: Pick<ReturnReceiptDraft, "counterBn" | "counterColor">,
  last: LastCounterReadings | null,
): { bn: boolean; color: boolean } {
  if (!last) return { bn: false, color: false };
  const bn = parsedCounter(draft.counterBn);
  const color = parsedCounter(draft.counterColor);
  return {
    bn: bn !== null && last.counter_bn != null && bn < last.counter_bn,
    color: color !== null && last.counter_color != null && color < last.counter_color,
  };
}

export function needsCounterCorrection(draft: Pick<ReturnReceiptDraft, "counterBn" | "counterColor">, last: LastCounterReadings | null) {
  const reg = counterRegression(draft, last);
  return reg.bn || reg.color;
}

export function receiptDraftFromLast(last: LastCounterReadings | null): ReturnReceiptDraft {
  return {
    counterBn: last?.counter_bn != null ? String(last.counter_bn) : "",
    counterColor: last?.counter_color != null ? String(last.counter_color) : "",
    observations: "",
    photoKeys: [],
    counterCorrection: false,
  };
}

export function counterRegressionMessage(
  draft: Pick<ReturnReceiptDraft, "counterBn" | "counterColor" | "counterCorrection">,
  last: LastCounterReadings | null,
): string | null {
  if (draft.counterCorrection || !last) return null;
  const reg = counterRegression(draft, last);
  const parts: string[] = [];
  if (reg.bn && last.counter_bn != null) {
    parts.push(`B/N no puede ser menor que ${last.counter_bn.toLocaleString("es-CO")}`);
  }
  if (reg.color && last.counter_color != null) {
    parts.push(`Color no puede ser menor que ${last.counter_color.toLocaleString("es-CO")}`);
  }
  if (!parts.length) return null;
  return `${parts.join(". ")}. Marca la casilla si la lectura anterior estaba mal.`;
}

export function counterBelowLastMessage(
  field: "bn" | "color",
  last: LastCounterReadings,
): string | null {
  const value = field === "bn" ? last.counter_bn : last.counter_color;
  if (value == null) return null;
  const label = field === "bn" ? "B/N" : "Color";
  return `${label} no puede ser menor que ${value.toLocaleString("es-CO")}. Marca la casilla si la lectura anterior estaba mal.`;
}

export function hasPriorCounterReadings(last: LastCounterReadings | null): boolean {
  return last?.counter_bn != null || last?.counter_color != null;
}

export function validateReturnReceipt(
  draft: ReturnReceiptDraft,
  last: LastCounterReadings | null,
  mode: ReturnReceiptMode | null,
): string | null {
  if (!mode || mode === "without_report") return null;
  if (parsedCounter(draft.counterBn) === null) return "Ingresa el contador B/N.";
  if (parsedCounter(draft.counterColor) === null) return "Ingresa el contador color.";
  return validateReceiptCounters(draft, last, { requirePhotos: true });
}

/** Mensaje de error de formulario; null si puede guardar. */
export function validateReceiptCounters(
  draft: ReturnReceiptDraft,
  last: LastCounterReadings | null,
  options: { requirePhotos: boolean },
): string | null {
  const reg = counterRegression(draft, last);
  const lower = reg.bn || reg.color;
  if (lower && !draft.counterCorrection) {
    const parts: string[] = [];
    if (reg.bn && last?.counter_bn != null) {
      parts.push(`B/N no puede ser menor que ${last.counter_bn.toLocaleString("es-CO")}`);
    }
    if (reg.color && last?.counter_color != null) {
      parts.push(`Color no puede ser menor que ${last.counter_color.toLocaleString("es-CO")}`);
    }
    return `${parts.join(". ")}. Marca la casilla si la lectura anterior estaba mal.`;
  }
  if (lower && draft.counterCorrection && !draft.photoKeys.length) {
    return "Adjunta al menos una imagen del contador del equipo.";
  }
  if (options.requirePhotos && !draft.photoKeys.length) {
    return "Agrega al menos una foto de recepción.";
  }
  return null;
}