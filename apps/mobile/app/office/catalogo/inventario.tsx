import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Image, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadCatalogProducts, mediaObjectUrl, receiveInventoryPrinters, type CatalogProduct } from "../../../src/api";
import { CatalogOptionCards } from "../../../src/catalog-option-cards";
import { Card, Icon, OutlineButton, Screen } from "../../../src/chrome";
import { InventoryCamera } from "../../../src/inventory-camera";
import { SupplyInventory } from "../../../src/inventory-supplies";
import { readToken } from "../../../src/session";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { enableScanAudio, playScanBeep } from "../../../src/scan-beep";
import { ConfirmActionButton } from "../../../src/confirm-action-button";
import { radius, stitch, type } from "../../../src/theme";

const inventoryTypes = [
  { id: "printers", label: "Impresoras", icon: "print" },
  { id: "supplies", label: "Suministros", icon: "inventory-2" },
] as const;

export default function Inventory() {
  const [kind, setKind] = useState("");
  return kind === "supplies" ? <SupplyInventory onBack={() => setKind("")} /> : (
    <PrinterInventory kind={kind} onKindChange={setKind} />
  );
}

function PrinterInventory({ kind, onKindChange }: { kind: string; onKindChange: (kind: string) => void }) {
  const [models, setModels] = useState<CatalogProduct[]>([]);
  const [productId, setProductId] = useState("");
  const [search, setSearch] = useState("");
  const [serial, setSerial] = useState("");
  const [manualRows, setManualRows] = useState<string[]>([]);
  const [serials, setSerials] = useState<string[]>([]);
  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [savedText, setSavedText] = useState("");
  const closeSaved = useCallback(() => setSavedText(""), []);
  const draft = useRef<string[]>([]);
  const receiptId = useRef<string | null>(null);
  const applying = useRef(false);
  const reader = useRef<TextInput>(null);
  const model = models.find((item: CatalogProduct) => item.id === productId);
  const filteredModels = models.filter((item) => {
    const query = search.trim().toLowerCase();
    return !query || [item.name, item.sku, item.brand_name, item.series_name]
      .filter(Boolean).join(" ").toLowerCase().includes(query);
  });

  useEffect(() => {
    void readToken().then(async (token) => {
      if (!token) throw new Error("Inicia sesión para recibir impresoras.");
      const catalog = await loadCatalogProducts(token);
      setModels(catalog.products.filter((item) => item.category_id === "impresoras"));
    }).catch((err: Error) => setError(err.message));
  }, []);

  useFocusEffect(useCallback(() => () => setCamera(false), []));

  function updateDraft(next: string[]) {
    draft.current = next;
    receiptId.current = null;
    setSerials(next);
  }

  function addSerial(raw: string): boolean {
    if (applying.current) return false;
    const value = raw.trim().toUpperCase();
    if (!value) return false;
    setError("");
    if (value.length > 150 || /[\x00-\x1f\x7f]/.test(value)) {
      setMessage("No se pudo leer un número de serie válido.");
      return false;
    }
    if (draft.current.includes(value)) {
      setMessage(`Ya escaneado: ${value}`);
      return false;
    }
    if (draft.current.length >= 100) {
      setMessage("El lote ya tiene 100 impresoras. Revisa y aplica esta recepción antes de continuar.");
      return false;
    }
    updateDraft([value, ...draft.current]);
    setMessage(`Agregada: ${value}`);
    return true;
  }

  function submitSerial() {
    if (addSerial(serial)) playScanBeep();
    setSerial("");
    reader.current?.focus();
  }

  function addManualRow() {
    if (manualRows.length >= 20) return;
    setManualRows((rows) => [...rows, ""]);
  }

  function submitManualRow(index: number) {
    const value = manualRows[index] ?? "";
    if (!value.trim()) return;
    addSerial(value);
    setManualRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
  }

  function goBackToModels() {
    if (applying.current) return;
    function leaveModel() {
      updateDraft([]);
      setManualRows([]);
      setCamera(false);
      setProductId("");
      setMessage("");
      setError("");
    }

    if (draft.current.length) {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        if (window.confirm("Las series capturadas que aún no has aplicado se perderán. ¿Quieres salir?")) leaveModel();
      } else {
        Alert.alert("¿Salir del registro?", "Las series capturadas que aún no has aplicado se perderán.", [
          { text: "Seguir registrando", style: "cancel" },
          { text: "Salir", style: "destructive", onPress: leaveModel },
        ]);
      }
      return;
    }
    leaveModel();
  }

  function selectModel(id: string) {
    setProductId(id);
    setError("");
    setMessage("");
    setSerial("");
    setManual(false);
    setManualRows([]);
    setCamera(true);
    enableScanAudio();
  }

  async function apply() {
    if (applying.current || !model || !draft.current.length) return;
    applying.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Inicia sesión para recibir impresoras.");
      receiptId.current ??= randomUUID();
      const { count } = await receiveInventoryPrinters(token, {
        id: receiptId.current, productId: model.id, serials: draft.current,
      });
      updateDraft([]);
      setSerial("");
      setCamera(false);
      setManual(false);
      setProductId("");
      setSavedText(`${count} ${count === 1 ? "impresora registrada" : "impresoras registradas"} en el inventario.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo aplicar la recepción.");
    } finally {
      applying.current = false;
      setBusy(false);
    }
  }

  if (savedText) {
    return <SentSuccessOverlay title="Inventario actualizado" subtitle={savedText} onDone={closeSaved} />;
  }

  return (
    <Screen>
      {!model ? (
        <Pressable accessibilityRole="button"
          onPress={() => kind ? onKindChange("") : router.replace("/office/catalogo")} style={styles.catalogBack}>
          <Icon name="arrow-back" size={16} color={stitch.primary} />
          <Text style={styles.catalogBackText}>{kind ? "Volver a registrar inventario" : "Volver a inventario"}</Text>
        </Pressable>
      ) : null}
      {!kind ? (
        <CatalogOptionCards options={inventoryTypes.map(({ id, label, icon }) => ({
          title: label, icon, onPress: () => onKindChange(id),
        }))} />
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      {!kind ? null : !model ? (
        <>
          <TextInput value={search} onChangeText={setSearch}
            placeholder="Buscar por nombre, SKU o marca" placeholderTextColor={stitch.secondary}
            autoCorrect={false} autoCapitalize="none" style={styles.search} />
          {filteredModels.length === 0 ? <Text style={styles.empty}>No hay impresoras que coincidan con la búsqueda.</Text> : null}
          <View style={styles.grid}>
            {filteredModels.map((item) => (
              <Pressable key={item.id} style={({ pressed }) => [styles.productCard, pressed && styles.cardPressed]}
                onPress={() => selectModel(item.id)} accessibilityRole="button" accessibilityLabel={`Seleccionar ${item.name}`}>
                <View style={[styles.photo, item.image_key ? styles.photoWhite : null]}>
                  {item.image_key ? <Image source={{ uri: mediaObjectUrl(item.image_key) }} style={styles.photoImage} resizeMode="contain" />
                    : <Icon name="print" size={36} color="#fff" />}
                </View>
                <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
                <Text style={styles.sku}>SKU: {item.sku}</Text>
                {item.brand_name ? <Text style={styles.brand} numberOfLines={1}>{item.brand_name}</Text> : null}
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        <Card style={styles.card}>
          <View style={styles.modelHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Volver a modelos" onPress={goBackToModels} style={styles.back}>
              <Icon name="arrow-back" size={22} color={stitch.primary} />
            </Pressable>
            <Text style={styles.modelTitle} numberOfLines={2}>{model?.name}</Text>
          </View>
          <Text style={styles.label}>
            {serials.length} {serials.length === 1 ? "impresora" : "impresoras"} en el lote
          </Text>
          {camera ? (
            <InventoryCamera repeatAfterRemoval onClose={() => setCamera(false)} onCode={addSerial} />
          ) : (
            <OutlineButton title="Abrir cámara" onPress={() => { enableScanAudio(); Keyboard.dismiss(); setCamera(true); }} />
          )}
          <View style={styles.listHeader}>
            <Text style={styles.label}>Números de serie</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Añadir serie manualmente" disabled={busy || manualRows.length >= 20}
              onPress={() => { Keyboard.dismiss(); addManualRow(); }} style={styles.addRow}>
              <Icon name="add" size={22} color="#fff" />
            </Pressable>
          </View>
          {manualRows.map((value, index) => (
            <View key={`manual-${index}`} style={[styles.row, index % 2 === 0 ? styles.rowRed : styles.rowWhite]}>
              <TextInput ref={index === manualRows.length - 1 ? reader : undefined} style={styles.inlineInput}
                accessibilityLabel={`Número de serie manual ${index + 1}`} value={value} autoFocus={index === manualRows.length - 1}
                autoCapitalize="characters" autoCorrect={false} maxLength={150} editable={!busy}
                placeholder="Escribe el número de serie" onChangeText={(text) => setManualRows((rows) => rows.map((row, i) => i === index ? text : row))}
                onSubmitEditing={() => submitManualRow(index)} />
              <Pressable accessibilityRole="button" accessibilityLabel="Agregar número de serie" onPress={() => submitManualRow(index)}>
                <Icon name="check" size={22} color={stitch.primary} />
              </Pressable>
            </View>
          ))}
          {serials.map((value: string, index: number) => (
            <View key={value} style={[styles.row, index % 2 === 0 ? styles.rowRed : styles.rowWhite]}>
              <Text style={styles.serial}>{value}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${value}`} disabled={busy}
                onPress={() => { updateDraft(draft.current.filter((item) => item !== value)); setError(""); }}>
                <Text style={styles.error}>Quitar</Text>
              </Pressable>
            </View>
          ))}
          <ConfirmActionButton
            title="Actualizar stock"
            busyTitle="Actualizando…"
            busy={busy}
            disabled={busy || !serials.length}
            onConfirm={() => void apply()}
          />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  catalogBack: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  catalogBackText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  card: { gap: 10 },
  modelHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  back: { padding: 8, marginLeft: -8 },
  modelTitle: { ...type.headlineMd, color: stitch.onSurface, flex: 1 },
  label: { ...type.labelMd, color: stitch.onSurface },
  search: {
    backgroundColor: "#fff", borderWidth: 1, borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: stitch.onSurface,
  },
  empty: { ...type.bodyMd, color: stitch.secondary, paddingVertical: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  productCard: { width: "48%", backgroundColor: "#fff", borderWidth: 1, borderColor: "#e6e6e6", borderRadius: 8, padding: 10, gap: 4 },
  cardPressed: { opacity: 0.92 },
  photo: { width: "100%", aspectRatio: 1, borderRadius: 6, backgroundColor: stitch.primaryContainer, alignItems: "center", justifyContent: "center", marginBottom: 6, overflow: "hidden" },
  photoWhite: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#e6e6e6" },
  photoImage: { width: "100%", height: "100%" },
  productName: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", minHeight: 40 },
  sku: { fontSize: 10, letterSpacing: 0.4, color: stitch.secondary, fontWeight: "600" },
  brand: { fontSize: 12, color: stitch.secondary },
  listHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  addRow: { width: 38, height: 38, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: stitch.primary },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  rowRed: { backgroundColor: "rgba(183,0,12,0.08)" },
  rowWhite: { backgroundColor: "#fff" },
  serial: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  inlineInput: { ...type.bodyMd, color: stitch.onSurface, flex: 1, paddingVertical: 6 },
  input: {
    ...type.bodyMd, color: stitch.onSurface, padding: 10, borderWidth: 1,
    borderColor: stitch.outlineVariant, borderRadius: radius.md, backgroundColor: stitch.surfaceContainerLowest,
  },
  error: { color: stitch.primary, fontWeight: "600" },
});
