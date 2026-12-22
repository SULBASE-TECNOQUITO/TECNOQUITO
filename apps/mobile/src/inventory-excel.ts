export type PrinterFeatures = {
  printer?: boolean;
  fax?: boolean;
  scanner?: boolean;
  duplex?: boolean;
  finisher?: boolean;
  radf?: boolean;
};

export type ParsedPackingRow = {
  rowNumber: number;
  make: string;
  model: string;
  serial: string;
  initialMeter: number | null;
  year: number | null;
  madeIn: string | null;
  features: PrinterFeatures;
  duplicateInFile: boolean;
};

export type CatalogModelRef = {
  id: string;
  name: string;
  brand_name?: string | null;
};

function cleanText(value: unknown): string {
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function headerKey(value: unknown): string {
  return cleanText(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Normaliza nombres de modelo para cruzar p.ej. "IM C 2000" con "Ricoh IM C2000" o "im-c2000". */
export function normalizeModelKey(raw: string, brand?: string | null): string {
  let text = cleanText(raw)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
  const cleanBrand = brand
    ? cleanText(brand)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "")
    : "";
  if (cleanBrand && text.startsWith(cleanBrand) && text.length > cleanBrand.length) {
    text = text.slice(cleanBrand.length);
  }
  return text;
}

function parseBoolFlag(value: unknown): boolean | undefined {
  const clean = cleanText(value).toLowerCase();
  if (!clean) return undefined;
  if (clean === "x" || clean === "si" || clean === "sí" || clean === "yes" || clean === "1" || clean === "true") {
    return true;
  }
  if (clean === "0" || clean === "no" || clean === "false" || clean === "-") {
    return false;
  }
  return undefined;
}

function parseIntOrNull(value: unknown, min: number, max: number): number | null {
  if (value == null || value === "") return null;
  const normalized = typeof value === "number" ? value : Number(String(value).replace(/[,\s]/g, ""));
  if (!Number.isFinite(normalized)) return null;
  const rounded = Math.round(normalized);
  if (rounded < min || rounded > max) return null;
  return rounded;
}

const COLUMN_ALIASES = {
  make: ["make", "marca", "brand"],
  model: ["model", "modelo"],
  serial: ["serialnumber", "serial", "serie", "numeroserie", "ns", "sn", "nroserie"],
  meter: ["meter", "contador", "contadorinicial", "counter", "total", "lectura"],
  year: ["year", "ano", "anio"],
  madeIn: ["madein", "origen", "pais", "country", "paisdeorigen"],
  printer: ["printer", "impresora"],
  fax: ["fax"],
  scanner: ["scanner", "escaner"],
  duplex: ["duplex"],
  finisher: ["finisher", "finalizador"],
  radf: ["radf", "adf"],
} as const;

type ColumnIndexMap = Partial<Record<keyof typeof COLUMN_ALIASES, number>>;

function detectHeaderRow(matrix: unknown[][]): { headerIndex: number; map: ColumnIndexMap } | null {
  const maxScan = Math.min(matrix.length, 25);
  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const map: ColumnIndexMap = {};
    for (let c = 0; c < row.length; c++) {
      const key = headerKey(row[c]);
      if (!key) continue;
      for (const field of Object.keys(COLUMN_ALIASES) as (keyof typeof COLUMN_ALIASES)[]) {
        if (map[field] != null) continue;
        if ((COLUMN_ALIASES[field] as readonly string[]).includes(key)) {
          map[field] = c;
        }
      }
    }
    if (map.serial != null && map.model != null) {
      return { headerIndex: i, map };
    }
  }
  return null;
}

/** Parsea una matriz de celdas (de xlsx/csv) detectando automáticamente el encabezado. */
export function parsePackingListMatrix(matrix: unknown[][]): {
  headerRowNumber: number;
  rows: ParsedPackingRow[];
} {
  const detected = detectHeaderRow(matrix);
  if (!detected) {
    throw new Error("No se encontraron las columnas de Modelo y Serie (Model / Serial Number) en las primeras 25 filas.");
  }

  const { headerIndex, map } = detected;
  const rows: ParsedPackingRow[] = [];
  const seenSerials = new Set<string>();

  for (let i = headerIndex + 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const serial = cleanText(map.serial != null ? row[map.serial] : "").toUpperCase();
    const model = cleanText(map.model != null ? row[map.model] : "");
    if (!serial && !model) continue;
    if (!serial) continue;

    const make = cleanText(map.make != null ? row[map.make] : "");
    const initialMeter = map.meter != null ? parseIntOrNull(row[map.meter], 0, 50_000_000) : null;
    const year = map.year != null ? parseIntOrNull(row[map.year], 1990, 2100) : null;
    const madeIn = cleanText(map.madeIn != null ? row[map.madeIn] : "") || null;

    const features: PrinterFeatures = {};
    for (const key of ["printer", "fax", "scanner", "duplex", "finisher", "radf"] as const) {
      const col = map[key];
      if (col == null) continue;
      const flag = parseBoolFlag(row[col]);
      if (flag !== undefined) features[key] = flag;
    }

    const duplicateInFile = seenSerials.has(serial);
    seenSerials.add(serial);

    rows.push({
      rowNumber: i + 1,
      make,
      model,
      serial,
      initialMeter,
      year,
      madeIn,
      features,
      duplicateInFile,
    });
  }

  return { headerRowNumber: headerIndex + 1, rows };
}

/** Busca la mejor coincidencia automática de un modelo del Excel contra el catálogo de impresoras. */
export function matchCatalogModel(
  excelModel: string,
  excelMake: string,
  catalog: CatalogModelRef[],
): CatalogModelRef | null {
  const target = normalizeModelKey(excelModel, excelMake);
  if (!target) return null;

  for (const item of catalog) {
    const byId = normalizeModelKey(item.id, item.brand_name);
    const byName = normalizeModelKey(item.name, item.brand_name);
    const byNameRaw = normalizeModelKey(item.name);
    const byNameNoRicoh = normalizeModelKey(item.name, "ricoh");
    if (target === byId || target === byName || target === byNameRaw || target === byNameNoRicoh) {
      return item;
    }
  }
  return null;
}

export function formatFeaturesShort(features: PrinterFeatures): string {
  const labels: string[] = [];
  if (features.fax) labels.push("Fax");
  if (features.duplex) labels.push("Dúplex");
  if (features.finisher) labels.push("Finisher");
  if (features.radf) labels.push("RADF");
  return labels.join(" · ");
}
