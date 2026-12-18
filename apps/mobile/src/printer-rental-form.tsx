import { useEffect, useRef, useState } from "react";
import {
  Alert, Image, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from "react-native";
import { router } from "expo-router";
import {
  assignPrinterRental, loadCatalogProducts, loadCompanies, loadCompany, lookupInventoryCode, lookupInventorySerial,
  mediaObjectUrl, uploadCheckoutDocument, type CatalogProduct, type CompanyListItem, type CompanyLocation,
} from "./api";
import { Card, Icon, OutlineButton, PrimaryButton, Screen } from "./chrome";
import { DateInput } from "./date-input";
import { InventoryCamera } from "./inventory-camera";
import { pickPdfFile, type PickedPdf } from "./pick-media";
import { companyLocationOption, SelectMenu } from "./select-menu";
import { enableScanAudio, playScanBeep } from "./scan-beep";
import { SentSuccessOverlay } from "./sent-success";
import { ConfirmActionButton } from "./confirm-action-button";
import { readToken } from "./session";
import { radius, stitch, type } from "./theme";
import { bogotaDateKey, formatBogotaFullDate, rentalMinEndKey } from "./time-bogota";

type Option = { id: string; label: string };
type LockedUnit = { serial: string; productId: string };

function confirmAction(message: string): Promise<boolean> {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return Promise.resolve(window.confirm(message));
  }
  return new Promise((resolve) => {
    Alert.alert("¿Estás seguro?", message, [
      { text: "No", style: "cancel", onPress: () => resolve(false) },
      { text: "Sí, cancelar", style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

function productSpecs(product: CatalogProduct): string[] {
  return [
    product.series_name ? `Serie ${product.series_name}` : null,
    product.ppm != null ? `${product.ppm} ppm` : null,
    product.max_format_name ?? null,
    product.brand_name ?? null,
  ].filter(Boolean) as string[];
}

function ProductSummaryCard({
  product,
  serial,
  confirmSerial,
}: {
  product: CatalogProduct;
  serial: string;
  confirmSerial?: boolean;
}) {
  const specs = productSpecs(product);
  return (
    <View style={styles.summaryHero}>
      <View style={[styles.summaryPhoto, product.image_key ? styles.summaryPhotoWhite : null]}>
        {product.image_key ? (
          <Image source={{ uri: mediaObjectUrl(product.image_key) }} style={styles.summaryPhotoImage} resizeMode="contain" />
        ) : (
          <Icon name="print" size={48} color="#fff" />
        )}
      </View>
      <Text style={styles.summaryName}>{product.name}</Text>
      <Text style={styles.summarySerial}>N/S {serial}</Text>
      {confirmSerial ? (
        <Text style={styles.confirmSerialHint}>Revisa que el N/S coincida con la etiqueta de la máquina.</Text>
      ) : null}
      {product.sku ? <Text style={styles.summaryMeta}>SKU {product.sku}</Text> : null}
      {specs.length ? <Text style={styles.summarySpecs}>{specs.join(" · ")}</Text> : null}
      {product.description ? <Text style={styles.summaryDesc}>{product.description}</Text> : null}
    </View>
  );
}

/**
 * Asigna una impresora del inventario a un cliente como renta o compra.
 * - Desde la sede del cliente (`scanFirst`): escanear y confirmar asignación.
 * - Desde la sede del cliente: `scanFirst` — escanear, resumen y deslizar para confirmar.
 */
export function PrinterRentalForm({
  serial: fixedSerial,
  companyId: fixedCompanyId,
  locationId: fixedLocationId,
  models,
  scanFirst = false,
  cancelToClients = false,
  onSaved,
  onCancel,
}: {
  serial?: string;
  companyId?: string;
  locationId?: string;
  models?: Option[];
  scanFirst?: boolean;
  cancelToClients?: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const sedeFlow = Boolean(scanFirst && fixedCompanyId && fixedLocationId && models);
  const [step, setStep] = useState<"scan" | "summary">(sedeFlow && !fixedSerial ? "scan" : "summary");
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [companies, setCompanies] = useState<CompanyListItem[]>([]);
  const [locations, setLocations] = useState<CompanyLocation[]>([]);
  const [companyId, setCompanyId] = useState(fixedCompanyId ?? "");
  const [locationId, setLocationId] = useState(fixedLocationId ?? "");
  const [locked, setLocked] = useState<LockedUnit | null>(
    fixedSerial ? { serial: fixedSerial, productId: "" } : null,
  );
  const [camera, setCamera] = useState(sedeFlow);
  const [manualRows, setManualRows] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [kind, setKind] = useState<"rent" | "sale">("rent");
  const [startsOn, setStartsOn] = useState(bogotaDateKey);
  const [endsOn, setEndsOn] = useState("");
  const [hasEnd, setHasEnd] = useState(false);
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentFile, setDocumentFile] = useState<PickedPdf | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedTitle, setSavedTitle] = useState("");
  const saving = useRef(false);
  const uploadedDocument = useRef<string | null>(null);
  const reader = useRef<TextInput>(null);

  const serial = fixedSerial ?? locked?.serial ?? "";
  const product = locked?.productId ? catalog.find((item) => item.id === locked.productId) ?? null : null;
  const today = bogotaDateKey();
  const minEnd = kind === "rent" ? rentalMinEndKey(startsOn) : "";
  const startTooEarly = kind === "rent" && !!startsOn.trim() && startsOn < today;
  const endTooEarly = kind === "rent" && hasEnd && !!endsOn.trim() && endsOn < minEnd;
  const canAssign = Boolean(serial && companyId && documentNumber.trim() && documentFile
    && (kind !== "rent" || (startsOn.trim() && !startTooEarly && !endTooEarly && (!hasEnd || endsOn.trim()))));

  function changeStartsOn(next: string) {
    const value = next && next < today ? today : next;
    setStartsOn(value);
    if (!value) return;
    const minimum = rentalMinEndKey(value);
    if (hasEnd && (!endsOn || endsOn < minimum)) setEndsOn(minimum);
  }

  function changeVencimiento(id: string) {
    const dated = id === "dated";
    setHasEnd(dated);
    if (dated) setEndsOn((current) => (current && current >= rentalMinEndKey(startsOn) ? current : rentalMinEndKey(startsOn)));
  }

  useEffect(() => {
    if (!sedeFlow && !fixedSerial) return;
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const result = await loadCatalogProducts(token);
      if (active) setCatalog(result.products.filter((item) => item.category_id === "impresoras"));
    })().catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [sedeFlow, fixedSerial]);

  useEffect(() => {
    if (fixedCompanyId) return;
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const result = await loadCompanies(token);
      if (active) setCompanies(result.items);
    })().catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [fixedCompanyId]);

  useEffect(() => {
    if (!companyId || fixedLocationId) return;
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const result = await loadCompany(token, companyId);
      if (active) setLocations(result.locations);
    })().catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [companyId, fixedLocationId]);

  useEffect(() => {
    if (!fixedSerial || locked?.productId || !catalog.length) return;
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) return;
      const { unit } = await lookupInventorySerial(token, fixedSerial);
      if (!active || !unit) return;
      setLocked({ serial: unit.serial, productId: unit.product_id });
    })().catch(() => undefined);
    return () => { active = false; };
  }, [fixedSerial, catalog.length, locked?.productId]);

  async function serialLookupError(token: string, code: string): Promise<string> {
    const { product } = await lookupInventoryCode(token, code);
    if (product?.id) {
      const row = catalog.find((item) => item.id === product.id);
      const isPrinter = row?.category_id === "impresoras" || models?.some((item) => item.id === product.id);
      if (isPrinter) {
        return "Ese código no es un número de serie registrado. Escanea el N/S de la impresora o regístrala primero en Inventario.";
      }
      return "Este código pertenece a un suministro u otro producto. Escanea el número de serie (N/S) de la impresora.";
    }
    return "Esa serie no está registrada en el inventario. Regístrala primero en Inventario.";
  }

  async function lockSerial(raw: string, fromCamera = false, manualIndex?: number) {
    const value = raw.trim().toUpperCase();
    if (!value || looking || saving.current) return;
    setCamera(false);
    setLooking(true);
    setError("");
    setLocked(null);
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const { unit } = await lookupInventorySerial(token, value);
      if (!unit) throw new Error(await serialLookupError(token, value));
      if (unit.retired_at) throw new Error("Esa serie está dada de baja operativa.");
      if (!unit.in_stock) throw new Error("Esa impresora no está en stock: ya está asignada o salió del inventario.");
      setLocked({ serial: unit.serial, productId: unit.product_id });
      setManualRows([]);
      if (!fromCamera) playScanBeep();
      if (sedeFlow) setStep("summary");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo buscar la serie.");
      if (manualIndex !== undefined) {
        setManualRows((rows) => rows.filter((_, index) => index !== manualIndex));
      }
      if (fromCamera && sedeFlow) {
        enableScanAudio();
        setCamera(true);
      }
    } finally {
      setLooking(false);
    }
  }

  function addManualRow() {
    if (manualRows.length >= 5) return;
    setManualRows((rows) => [...rows, ""]);
  }

  function submitManualRow(index: number) {
    void lockSerial(manualRows[index] ?? "", false, index);
  }

  async function requestCancel() {
    if (saving.current || busy) return;
    const discard = sedeFlow && (locked || step === "summary");
    const message = cancelToClients
      ? discard
        ? "¿Seguro que quieres cancelar? Volverás a la lista de clientes sin asignar la impresora."
        : "¿Seguro que quieres cancelar y volver a la lista de clientes?"
      : discard
        ? "¿Seguro que quieres cancelar? Se descartará la serie capturada."
        : "¿Seguro que quieres cancelar?";
    if (!(await confirmAction(message))) return;
    if (cancelToClients) {
      router.replace("/office/clientes");
      return;
    }
    onCancel();
  }

  async function save() {
    if (saving.current || !canAssign || !documentFile) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      if (kind === "rent" && startsOn.trim() < today) {
        throw new Error("El inicio del alquiler no puede ser anterior a hoy.");
      }
      if (kind === "rent" && hasEnd && endsOn.trim() < rentalMinEndKey(startsOn.trim())) {
        throw new Error(`La fecha de finalización debe ser al menos un mes después del inicio (${rentalMinEndKey(startsOn.trim())}).`);
      }
      const documentKey = uploadedDocument.current ?? await uploadCheckoutDocument(token, documentFile.file);
      uploadedDocument.current = documentKey;
      await assignPrinterRental(token, {
        serial, companyId, locationId: locationId || null, kind, startsOn: kind === "rent" ? startsOn.trim() : undefined,
        endsOn: kind === "rent" && hasEnd ? endsOn.trim() : null,
        documentNumber: documentNumber.trim(), documentKey,
      });
      setSavedTitle(kind === "rent" ? "Impresora asignada" : "Compra registrada");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo asignar la impresora.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function attachDocument() {
    try {
      const file = await pickPdfFile();
      if (!file) return;
      uploadedDocument.current = null;
      setDocumentFile(file);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo adjuntar el PDF.");
    }
  }

  function assignmentFields() {
    return (
      <>
        <SelectMenu label="Tipo" value={kind} options={[
          { id: "rent", label: "Alquiler" }, { id: "sale", label: "Venta" },
        ]} onChange={(id) => setKind(id === "sale" ? "sale" : "rent")} />
        {fixedCompanyId ? null : (
          <SelectMenu label="Cliente" value={companyId} options={companies.map((item) => ({ id: item.id, label: item.name }))}
            onChange={(id) => {
              if (id === companyId) return;
              setCompanyId(id);
              setLocationId("");
              setLocations([]);
              setError("");
            }} />
        )}
        {fixedLocationId ? null : <SelectMenu label="Sede" value={locationId || "unassigned"}
          options={[{ id: "unassigned", label: "Sin sede asignada" }, ...locations.map((loc) => companyLocationOption(loc))]}
          onChange={(value) => setLocationId(value === "unassigned" ? "" : value)} />}
        <View style={styles.field}>
          <Text style={styles.label}>{kind === "sale" ? "Número de factura" : "Número de contrato"}</Text>
          <TextInput accessibilityLabel={kind === "sale" ? "Número de factura" : "Número de contrato"}
            style={styles.input} value={documentNumber} maxLength={100} editable={!busy} onChangeText={setDocumentNumber} />
          <OutlineButton title={kind === "sale" ? "Adjuntar factura PDF" : "Adjuntar contrato PDF"}
            onPress={busy ? undefined : () => void attachDocument()} />
          {documentFile ? <Text style={styles.meta}>{documentFile.name}</Text> : null}
        </View>
        {kind === "rent" ? (
          <View style={styles.field}>
            <Text style={styles.label}>Inicio del alquiler</Text>
            <DateInput accessibilityLabel="Inicio del alquiler" value={startsOn} min={today} onChange={changeStartsOn} editable={!busy} />
            {startTooEarly ? <Text style={styles.errorHint}>El alquiler cuenta desde hoy en adelante.</Text> : null}
          </View>
        ) : <Text style={styles.meta}>La fecha y hora de la compra se registran automáticamente al guardar.</Text>}
        {kind === "rent" ? <SelectMenu label="Vencimiento" value={hasEnd ? "dated" : "open"} options={[
          { id: "open", label: "Sin fecha de finalización" }, { id: "dated", label: "Con fecha de finalización" },
        ]} onChange={changeVencimiento} /> : null}
        {kind === "rent" && hasEnd ? (
          <View style={styles.field}>
            <Text style={styles.label}>Fin del alquiler</Text>
            <DateInput accessibilityLabel="Fin del alquiler" value={endsOn} min={minEnd} onChange={setEndsOn} editable={!busy} />
            <Text style={styles.hint}>Al menos hasta {formatBogotaFullDate(minEnd)}.</Text>
            {endTooEarly ? <Text style={styles.errorHint}>Elige una fecha igual o posterior a {minEnd}.</Text> : null}
          </View>
        ) : null}
      </>
    );
  }

  if (savedTitle) {
    return (
      <SentSuccessOverlay
        title={savedTitle}
        subtitle={locationId ? "La impresora quedó asignada a la sede." : "El cliente puede asignar una sede desde Mis equipos."}
        onDone={() => { setSavedTitle(""); onSaved(); }}
      />
    );
  }

  if (sedeFlow && step === "scan") {
    return (
      <Screen>
        <Card style={styles.scanCard}>
          <Text accessibilityRole="header" style={styles.scanTitle}>Escanear impresora</Text>
          <Text style={styles.meta}>Lee el número de serie o escríbelo manualmente.</Text>
          {camera ? (
            <InventoryCamera onClose={() => setCamera(false)} onCode={(code) => void lockSerial(code, true)} />
          ) : (
            <OutlineButton title="Abrir cámara" onPress={() => { enableScanAudio(); Keyboard.dismiss(); setCamera(true); }} />
          )}
          <View style={styles.listHeader}>
            <Text style={styles.label}>Número de serie</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Añadir serie manualmente" disabled={looking || manualRows.length >= 5}
              onPress={() => { Keyboard.dismiss(); addManualRow(); }} style={styles.addRow}>
              <Icon name="add" size={22} color="#fff" />
            </Pressable>
          </View>
          {manualRows.map((value, index) => (
            <View key={`manual-${index}`} style={[styles.row, index % 2 === 0 ? styles.rowTint : styles.rowWhite]}>
              <TextInput ref={index === manualRows.length - 1 ? reader : undefined} style={styles.inlineInput}
                accessibilityLabel={`Número de serie manual ${index + 1}`} value={value} autoFocus={index === manualRows.length - 1}
                autoCapitalize="characters" autoCorrect={false} maxLength={150} editable={!looking}
                placeholder="Escribe el número de serie" onChangeText={(text) => {
                  setManualRows((rows) => rows.map((row, i) => i === index ? text : row));
                  if (error) setError("");
                }}
                onSubmitEditing={() => submitManualRow(index)} />
              <Pressable accessibilityRole="button" accessibilityLabel="Confirmar número de serie" disabled={looking}
                onPress={() => submitManualRow(index)}>
                <Icon name="check" size={22} color={stitch.primary} />
              </Pressable>
            </View>
          ))}
          {error ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text> : null}
          {looking ? <Text style={styles.meta}>Buscando serie…</Text> : null}
          <OutlineButton title="Cancelar" onPress={() => void requestCancel()} />
        </Card>
      </Screen>
    );
  }

  if (sedeFlow && step === "summary") {
    return (
      <Screen>
        <Card style={styles.form}>
          <Pressable accessibilityRole="button" accessibilityLabel="Volver al escáner" onPress={() => {
            setLocked(null);
            setError("");
            setManualRows([]);
            setStep("scan");
            enableScanAudio();
            setCamera(true);
          }} style={styles.backLink}>
            <Icon name="arrow-back" size={18} color={stitch.primary} />
            <Text style={styles.backLinkText}>Cambiar número de serie</Text>
          </Pressable>
          {product ? <ProductSummaryCard product={product} serial={serial} confirmSerial /> : (
            <Text style={styles.meta}>Serie {serial}</Text>
          )}
          {assignmentFields()}
          {error ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text> : null}
          <ConfirmActionButton
            title={kind === "rent" ? "Asignar en renta" : "Registrar compra"}
            busyTitle="Guardando…"
            busy={busy}
            disabled={busy || !canAssign}
            confirm={{
              title: kind === "rent" ? "¿Asignar en renta?" : "¿Registrar compra?",
              message: "Se guardará la salida de inventario con los datos ingresados.",
            }}
            onConfirm={() => void save()}
          />
          <OutlineButton title="Cancelar" onPress={() => void requestCancel()} />
        </Card>
      </Screen>
    );
  }

  return (
    <Card style={styles.form}>
      <Text style={styles.label}>{fixedSerial ? `Asignar impresora · ${fixedSerial}` : "Asignar impresora del inventario"}</Text>
      {product ? <ProductSummaryCard product={product} serial={serial} confirmSerial /> : null}
      {assignmentFields()}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <PrimaryButton title={busy ? "Guardando…" : kind === "rent" ? "Asignar en renta" : "Registrar compra"} onPress={() => void save()}
        disabled={busy || !canAssign} />
      <OutlineButton title="Cancelar" onPress={() => { if (!saving.current) void requestCancel(); }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  scanCard: { gap: 10 },
  scanTitle: { ...type.headlineMd, color: stitch.onSurface },
  field: { gap: 6 },
  label: { fontWeight: "700", color: stitch.onSurface },
  meta: { fontSize: 14, color: stitch.secondary, lineHeight: 20 },
  hint: { fontSize: 13, color: stitch.secondary },
  errorHint: { fontSize: 13, color: stitch.primary },
  errorText: { color: stitch.primary, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: stitch.surfaceContainerHigh, borderRadius: 8, padding: 10, color: stitch.onSurface },
  listHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  addRow: { width: 38, height: 38, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: stitch.primary },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  rowTint: { backgroundColor: "rgba(183,0,12,0.08)" },
  rowWhite: { backgroundColor: "#fff" },
  inlineInput: { ...type.bodyMd, color: stitch.onSurface, flex: 1, paddingVertical: 6 },
  serialLine: { ...type.bodyMd, color: stitch.onSurface, flex: 1, fontWeight: "600" },
  remove: { color: stitch.primary, fontWeight: "600" },
  backLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backLinkText: { fontSize: 14, fontWeight: "600", color: stitch.primary },
  summaryHero: { gap: 8 },
  summaryPhoto: {
    width: "100%", aspectRatio: 1.25, borderRadius: radius.md, backgroundColor: stitch.primaryContainer,
    alignItems: "center", justifyContent: "center", overflow: "hidden",
  },
  summaryPhotoWhite: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#ebebeb" },
  summaryPhotoImage: { width: "100%", height: "100%" },
  summaryName: { ...type.headlineMd, color: stitch.onSurface },
  summarySerial: { fontSize: 14, fontWeight: "700", color: stitch.secondary },
  confirmSerialHint: { fontSize: 13, fontWeight: "600", color: stitch.primary, textAlign: "center" },
  summaryMeta: { fontSize: 13, color: stitch.secondary },
  summarySpecs: { fontSize: 14, color: stitch.onSurface, lineHeight: 20 },
  summaryDesc: { fontSize: 13, color: stitch.secondary, lineHeight: 18 },
});
