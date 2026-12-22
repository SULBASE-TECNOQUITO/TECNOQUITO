import { createElement, useCallback, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { router, useFocusEffect } from "expo-router";
import * as XLSX from "xlsx";
import {
  checkInventorySerials,
  importInventoryPrinters,
  loadCatalogProducts,
  type CatalogProduct,
  type ImportInventoryPrinterItem,
} from "../../../src/api";
import { Badge, Card, Icon, OutlineButton, PrimaryButton, Screen } from "../../../src/chrome";
import {
  formatFeaturesShort,
  matchCatalogModel,
  parsePackingListMatrix,
  type ParsedPackingRow,
} from "../../../src/inventory-excel";
import { SelectMenu } from "../../../src/select-menu";
import { readToken } from "../../../src/session";
import { radius, space, stitch, type } from "../../../src/theme";

type PreviewRow = ParsedPackingRow & {
  matchedProductId: string | null;
  existsInDb: boolean;
  selected: boolean;
};

export default function ImportarExcelInventario() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [fileName, setFileName] = useState("");
  const [headerRowNumber, setHeaderRowNumber] = useState<number | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadPrinters = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    try {
      const res = await loadCatalogProducts(token, { fresh: true });
      setCatalog(res.products.filter((p) => p.category_id === "impresoras"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el catálogo");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadPrinters();
    }, [loadPrinters]),
  );

  const printerOptions = useMemo(
    () =>
      catalog.map((p) => ({
        id: p.id,
        label: [p.brand_name, p.name].filter(Boolean).join(" ") || p.id,
      })),
    [catalog],
  );

  const productLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of printerOptions) map.set(opt.id, opt.label);
    return map;
  }, [printerOptions]);

  const unmatchedModels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.duplicateInFile || row.existsInDb) continue;
      if (!row.matchedProductId) {
        counts.set(row.model, (counts.get(row.model) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([model, count]) => ({ model, count }));
  }, [rows]);

  const stats = useMemo(() => {
    let dupFile = 0;
    let dupDb = 0;
    let missingModel = 0;
    let selectedReady = 0;
    for (const row of rows) {
      if (row.duplicateInFile) dupFile++;
      else if (row.existsInDb) dupDb++;
      else if (!row.matchedProductId) missingModel++;
      else if (row.selected) selectedReady++;
    }
    return { total: rows.length, dupFile, dupDb, missingModel, selectedReady };
  }, [rows]);

  async function handleFile(file: File) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) throw new Error("El archivo no tiene hojas.");
      const sheet = workbook.Sheets[firstSheet]!;
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
      const parsed = parsePackingListMatrix(matrix);
      if (parsed.rows.length === 0) {
        throw new Error("No se encontraron filas con número de serie en el archivo.");
      }

      const token = await readToken();
      let existingSet = new Set<string>();
      if (token) {
        const check = await checkInventorySerials(
          token,
          parsed.rows.map((r) => r.serial),
        );
        existingSet = new Set(check.existing.map((e) => e.serial.toUpperCase()));
      }

      const preview: PreviewRow[] = parsed.rows.map((row) => {
        const matched = matchCatalogModel(row.model, row.make, catalog);
        const existsInDb = existingSet.has(row.serial.toUpperCase());
        const canSelect = !row.duplicateInFile && !existsInDb && Boolean(matched);
        return {
          ...row,
          matchedProductId: matched?.id ?? null,
          existsInDb,
          selected: canSelect,
        };
      });

      setFileName(file.name);
      setHeaderRowNumber(parsed.headerRowNumber);
      setRows(preview);
    } catch (err) {
      setRows([]);
      setFileName("");
      setHeaderRowNumber(null);
      setError(err instanceof Error ? err.message : "No se pudo leer el archivo Excel.");
    } finally {
      setBusy(false);
    }
  }

  function assignModelToAll(excelModel: string, productId: string) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.model !== excelModel) return row;
        const canSelect = !row.duplicateInFile && !row.existsInDb && Boolean(productId);
        return {
          ...row,
          matchedProductId: productId || null,
          selected: canSelect,
        };
      }),
    );
  }

  function toggleRow(index: number) {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (row.duplicateInFile || row.existsInDb || !row.matchedProductId) return row;
        return { ...row, selected: !row.selected };
      }),
    );
  }

  async function confirmImport() {
    const token = await readToken();
    if (!token) return;
    const ready: ImportInventoryPrinterItem[] = rows
      .filter((r) => r.selected && r.matchedProductId && !r.duplicateInFile && !r.existsInDb)
      .map((r) => ({
        productId: r.matchedProductId!,
        serial: r.serial,
        initialMeter: r.initialMeter,
        year: r.year,
        madeIn: r.madeIn,
        features: r.features,
      }));
    if (ready.length === 0) {
      setError("No hay filas listas para ingresar.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const chunkSize = 100;
      let totalImported = 0;
      for (let i = 0; i < ready.length; i += chunkSize) {
        const slice = ready.slice(i, i + chunkSize);
        const res = await importInventoryPrinters(token, { id: randomUUID(), items: slice });
        totalImported += res.count;
      }
      const importedSerials = new Set(ready.map((item) => item.serial));
      setRows((prev) =>
        prev.map((row) =>
          importedSerials.has(row.serial)
            ? { ...row, existsInDb: true, selected: false }
            : row,
        ),
      );
      setNotice(`Se ingresaron ${totalImported} impresoras al inventario correctamente.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la importación.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/catalogo")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Inventario</Text>
      </Pressable>

      <Card style={styles.card}>
        <Text style={styles.title}>Importar impresoras desde Excel</Text>
        <Text style={styles.help}>
          Sube un archivo .xlsx o .csv (como un packing list). Detectamos automáticamente la fila de encabezados, los modelos, series duplicadas, contador inicial, año, origen y accesorios.
        </Text>

        {Platform.OS === "web" ? (
          <>
            {createElement("input", {
              ref: fileInputRef,
              type: "file",
              accept: ".xlsx,.xls,.csv",
              style: { display: "none" },
              onChange: (event: Event) => {
                const input = event.target as HTMLInputElement;
                const file = input.files?.[0];
                if (file) void handleFile(file);
                input.value = "";
              },
            })}
            <OutlineButton
              title={busy ? "Leyendo archivo…" : fileName ? "Cambiar archivo Excel" : "Seleccionar archivo .xlsx / .csv"}
              onPress={() => {
                if (!busy) fileInputRef.current?.click();
              }}
            />
          </>
        ) : (
          <Text style={styles.help}>La carga masiva de Excel está disponible desde el navegador web.</Text>
        )}

        {fileName ? (
          <Text style={styles.meta}>
            Archivo: {fileName} (encabezados detectados en fila {headerRowNumber})
          </Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </Card>

      {rows.length > 0 ? (
        <>
          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>Resumen</Text>
            <View style={styles.statsRow}>
              <Badge text={`${stats.total} filas`} tone="neutral" />
              <Badge text={`${stats.selectedReady} listas`} tone="ok" />
              {stats.dupDb > 0 ? <Badge text={`${stats.dupDb} ya en inventario`} tone="warn" /> : null}
              {stats.dupFile > 0 ? <Badge text={`${stats.dupFile} repetidas`} tone="warn" /> : null}
              {stats.missingModel > 0 ? <Badge text={`${stats.missingModel} sin modelo`} tone="warn" /> : null}
            </View>

            {unmatchedModels.length > 0 ? (
              <View style={styles.unmatchedBox}>
                <Text style={styles.subTitle}>Asigna los modelos que no coincidieron automáticamente:</Text>
                {unmatchedModels.map((item) => (
                  <SelectMenu
                    key={item.model}
                    label={`"${item.model}" (${item.count} unidad${item.count === 1 ? "" : "es"})`}
                    value=""
                    options={printerOptions}
                    onChange={(productId) => assignModelToAll(item.model, productId)}
                    placeholder="Elegir modelo del catálogo"
                  />
                ))}
              </View>
            ) : null}

            <PrimaryButton
              title={busy ? "Ingresando…" : `Confirmar ingreso (${stats.selectedReady} equipos)`}
              disabled={busy || stats.selectedReady === 0}
              onPress={() => void confirmImport()}
            />
          </Card>

          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>Vista previa</Text>
            <View style={styles.list}>
              {rows.map((row, idx) => {
                const blocked = row.duplicateInFile || row.existsInDb || !row.matchedProductId;
                const badgeText = row.duplicateInFile
                  ? "Repetida"
                  : row.existsInDb
                    ? "Ya existe"
                    : !row.matchedProductId
                      ? "Sin modelo"
                      : row.selected
                        ? "Lista"
                        : "Omitida";
                const badgeTone = row.selected ? "ok" : blocked ? "warn" : "neutral";
                const extras = formatFeaturesShort(row.features);
                const metaParts = [
                  row.initialMeter != null ? `Contador inicial: ${row.initialMeter.toLocaleString("es-EC")}` : null,
                  row.year != null ? String(row.year) : null,
                  row.madeIn || null,
                  extras || null,
                ].filter(Boolean);

                return (
                  <Pressable
                    key={`${row.rowNumber}-${row.serial}`}
                    onPress={() => toggleRow(idx)}
                    style={[styles.rowCard, row.selected && styles.rowSelected, blocked && styles.rowBlocked]}
                  >
                    <View style={styles.rowTop}>
                      <View style={styles.rowLeft}>
                        <Icon
                          name={blocked ? "block" : row.selected ? "check-box" : "check-box-outline-blank"}
                          size={20}
                          color={blocked ? stitch.secondary : row.selected ? stitch.primary : stitch.secondary}
                        />
                        <Text style={styles.serial}>{row.serial}</Text>
                      </View>
                      <Badge text={badgeText} tone={badgeTone} />
                    </View>
                    <Text style={styles.model}>
                      {row.model}
                      {row.matchedProductId ? ` → ${productLabelById.get(row.matchedProductId) ?? row.matchedProductId}` : ""}
                    </Text>
                    {metaParts.length > 0 ? <Text style={styles.rowMeta}>{metaParts.join(" · ")}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
  card: { gap: 10, marginBottom: space.md },
  title: { ...type.headlineMd, color: stitch.onSurface },
  sectionTitle: { ...type.headlineMd, fontSize: 18, color: stitch.onSurface },
  subTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  help: { ...type.bodyMd, color: stitch.secondary },
  meta: { ...type.labelSm, color: stitch.secondary },
  error: { ...type.labelMd, color: stitch.error },
  notice: { ...type.labelMd, color: stitch.successText },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  unmatchedBox: {
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLow,
  },
  list: { gap: 8 },
  rowCard: {
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#e6e6e6",
    backgroundColor: "#fff",
    gap: 4,
  },
  rowSelected: { borderColor: "rgba(183,0,12,0.35)" },
  rowBlocked: { opacity: 0.72, backgroundColor: stitch.surfaceContainerLow },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  serial: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "700" },
  model: { ...type.labelMd, color: stitch.onSurface },
  rowMeta: { ...type.labelSm, color: stitch.secondary },
});
