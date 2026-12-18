import { useCallback, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { loadCatalogProduct, loadPrinterInventory, type CatalogProduct, type PrinterInventoryUnit } from "../../../../src/api";
import { Card, Icon, Screen } from "../../../../src/chrome";
import { PrinterSerialHistoryModal } from "../../../../src/printer-serial-history-modal";
import { readToken } from "../../../../src/session";
import { stitch, type } from "../../../../src/theme";
import {
  bogotaDateKey,
  formatBogotaDateKeySlash,
  formatBogotaDateTimeSlash,
} from "../../../../src/time-bogota";

type StockDetail = { product: CatalogProduct; units: PrinterInventoryUnit[] };
const stockColumns = ["Ingreso", "Número de serie"];
const rentedColumns = ["Asignación", "Número de serie", "Alquiler"];
const soldColumns = ["Compra", "Número de serie"];
const retiredColumns = ["Baja", "Número de serie"];

function rentalPeriodSlash(startsOn: string | null | undefined, endsOn: string | null | undefined): string {
  if (!startsOn) return "—";
  const today = bogotaDateKey();
  if (startsOn > today) return `Inicia el ${formatBogotaDateKeySlash(startsOn)}`;
  const end = endsOn
    ? `Hasta ${formatBogotaDateKeySlash(endsOn)}${endsOn < today ? " · Vencido" : ""}`
    : "Sin fecha de finalización";
  return `Inicio ${formatBogotaDateKeySlash(startsOn)} · ${end}`;
}
type Tab = "stock" | "rented" | "sold" | "retired";
const tabLabels: Record<Tab, string> = {
  stock: "En stock",
  rented: "Rentadas",
  sold: "Compradas",
  retired: "Baja operativa",
};
const emptyLabels: Record<Tab, string> = {
  stock: "No hay impresoras en stock.",
  rented: "No hay impresoras rentadas.",
  sold: "No hay impresoras compradas.",
  retired: "No hay impresoras dadas de baja.",
};

export default function ExistenciasProducto() {
  const { id, inventoryKind } = useLocalSearchParams<{ id: string; inventoryKind?: string }>();
  const [detail, setDetail] = useState<StockDetail | null>(null);
  const [error, setError] = useState("");
  const [historySerial, setHistorySerial] = useState("");
  const [tab, setTab] = useState<Tab>("stock");

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setDetail(null);
      setError("");
      void (async () => {
        const token = await readToken();
        if (!token) throw new Error("Sesión no válida");
        if (!id) throw new Error("Selecciona un producto válido.");
        const { product } = await loadCatalogProduct(token, id);
        const stock = product.category_id === "impresoras" ? await loadPrinterInventory(token, id) : null;
        if (active) setDetail({ product, units: stock?.items ?? [] });
      })().catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "No se pudo cargar el inventario.");
      });
      return () => {
        active = false;
      };
    }, [id]),
  );

  const printer = detail?.product.category_id === "impresoras";
  const inStock = detail?.units.filter((unit) => unit.in_stock && !unit.retired_at) ?? [];
  const groups: Record<Tab, PrinterInventoryUnit[]> = {
    stock: inStock,
    rented: detail?.units.filter((unit) => unit.kind === "rent" && !unit.retired_at) ?? [],
    sold: detail?.units.filter((unit) => unit.kind === "sale" && !unit.retired_at) ?? [],
    retired: detail?.units.filter((unit) => unit.retired_at) ?? [],
  };
  const tabUnits = groups[tab];
  const columns =
    tab === "stock" ? stockColumns
    : tab === "sold" ? soldColumns
    : tab === "retired" ? retiredColumns
    : rentedColumns;

  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Volver a inventario por artículos"
        style={styles.backLink}
        onPress={() =>
          router.replace(
            inventoryKind === "printers" || inventoryKind === "supplies"
              ? `/office/catalogo/existencias?kind=${inventoryKind}`
              : "/office/catalogo/existencias",
          )
        }
      >
        <Icon name="arrow-back" size={16} color={stitch.primary} />
        <Text style={styles.backLinkText}>Volver a inventario por artículos</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!detail && !error ? <ActivityIndicator color={stitch.primary} /> : null}
      {detail ? (
        <>
          <Text style={styles.title}>{detail.product.name}</Text>
          <Text style={styles.secondary}>SKU: {detail.product.sku}</Text>
          <Card>
            <View style={styles.stockBlock}>
              <Text style={styles.stock}>
                Stock: {printer ? inStock.length : (detail.product.stock_qty ?? 0)}
              </Text>
              {printer ? (
                <>
                  <Text style={styles.stock}>En renta: {groups.rented.length}</Text>
                  <Text style={styles.stock}>Vendidos: {groups.sold.length}</Text>
                  <Text style={styles.stock}>Baja operativa: {groups.retired.length}</Text>
                </>
              ) : null}
            </View>
            {printer ? (
              <>
                <View style={styles.tabs}>
                  {(["stock", "rented", "sold", "retired"] as const).map((key) => (
                    <Pressable
                      key={key}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: tab === key }}
                      onPress={() => setTab(key)}
                      style={[styles.tab, tab === key && styles.tabActive]}
                    >
                      <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
                        {tabLabels[key]} ({groups[key].length})
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {tabUnits.length ? (
                  <>
                  <Text style={styles.rowHint}>Toca una fila para ver el historial de la serie.</Text>
                  <ScrollView horizontal>
                    <View>
                      <View style={styles.row}>
                        {columns.map((label) => (
                          <Text key={label} style={[styles.cell, styles.header]}>
                            {label}
                          </Text>
                        ))}
                      </View>
                      {tabUnits.map((unit) => {
                        const values =
                          tab === "retired"
                            ? [
                                unit.retired_at ? formatBogotaDateTimeSlash(unit.retired_at) : "—",
                                unit.serial,
                              ]
                            : tab === "stock"
                              ? [
                                  unit.received_at ? formatBogotaDateTimeSlash(unit.received_at) : "—",
                                  unit.serial,
                                ]
                              : tab === "sold"
                                ? [
                                    unit.assigned_at ? formatBogotaDateTimeSlash(unit.assigned_at) : "—",
                                    unit.serial,
                                  ]
                                : [
                                    unit.assigned_at ? formatBogotaDateTimeSlash(unit.assigned_at) : "—",
                                    unit.serial,
                                    rentalPeriodSlash(unit.starts_on, unit.ends_on),
                                  ];
                        return (
                          <Pressable
                            key={unit.serial}
                            accessibilityRole="button"
                            accessibilityLabel={`Ver historial de ${unit.serial}`}
                            onPress={() => setHistorySerial(unit.serial)}
                            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                          >
                            {values.map((value, index) => (
                              <Text
                                key={columns[index]}
                                selectable
                                style={[styles.cell, index === 0 && value !== "—" ? styles.dateTimeCell : null]}
                              >
                                {value}
                              </Text>
                            ))}
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                  </>
                ) : (
                  <View style={styles.empty}>
                    <Image
                      source={require("../../../../assets/teki-empty.png")}
                      style={styles.emptyImage}
                      resizeMode="contain"
                      accessibilityLabel="Teki"
                    />
                    <Text style={styles.secondary}>{emptyLabels[tab]}</Text>
                  </View>
                )}
              </>
            ) : null}
          </Card>
          {historySerial ? (
            <PrinterSerialHistoryModal
              serial={historySerial}
              subtitle={detail.product.name}
              onClose={() => setHistorySerial("")}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowHint: { ...type.labelSm, color: stitch.secondary, marginBottom: 6 },
  tabs: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  tabActive: { backgroundColor: stitch.primary, borderColor: stitch.primary },
  tabText: { fontSize: 13, fontWeight: "600", color: stitch.onSurface },
  tabTextActive: { color: "#fff" },
  backLink: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  backLinkText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  title: { ...type.headlineLg, color: stitch.onSurface },
  secondary: { ...type.bodyMd, color: stitch.secondary },
  empty: { alignItems: "center", gap: 8, paddingVertical: 18 },
  emptyImage: { width: 96, height: 96 },
  stockBlock: { gap: 4 },
  stock: { ...type.labelMd, color: stitch.secondary, fontWeight: "600" },
  row: { flexDirection: "row", borderBottomWidth: 1, borderColor: stitch.surfaceContainerHigh },
  rowPressed: { backgroundColor: stitch.surfaceContainerLow },
  cell: { width: 150, padding: 10, gap: 6, color: stitch.onSurface },
  dateTimeCell: { color: stitch.dateTimeTint },
  header: { fontWeight: "700", backgroundColor: stitch.surfaceContainerHigh },
  error: { color: stitch.primary, fontWeight: "600" },
});