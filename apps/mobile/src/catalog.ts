export type CatalogLookup = { id: string; name: string; protected: number };

export function moneyLabel(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(value);
}

export function hasListPrice(
  salePrice: number | null | undefined,
  listPrice: number | null | undefined,
): boolean {
  return listPrice != null && Number.isFinite(listPrice) && salePrice != null && listPrice > salePrice;
}
