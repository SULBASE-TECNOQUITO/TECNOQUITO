export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export function money(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

export type LookupKind = "categories" | "brands" | "series" | "formats";

export const LOOKUP: Record<
  LookupKind,
  { table: string; productColumn: string; protectedMessage: string; order: string }
> = {
  categories: {
    table: "catalog_categories",
    productColumn: "category_id",
    protectedMessage: "Impresoras y Tóners no se pueden borrar",
    order: "protected desc, name",
  },
  brands: {
    table: "catalog_brands",
    productColumn: "brand_id",
    protectedMessage: "Ricoh no se puede borrar",
    order: "protected desc, name",
  },
  series: {
    table: "catalog_series",
    productColumn: "series_id",
    protectedMessage: "MP C e IM C no se pueden borrar",
    order: "protected desc, name",
  },
  formats: {
    table: "catalog_formats",
    productColumn: "max_format_id",
    protectedMessage: "Ese formato no se puede borrar",
    order: "sort_order, name",
  },
};
