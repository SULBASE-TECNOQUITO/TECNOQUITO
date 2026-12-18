import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Keyboard, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  loadCatalogProducts,
  loadCompany,
  lookupInventorySerial,
  registerPrinterCheckout,
  uploadCheckoutDocument,
  type CatalogProduct,
  type CheckoutStockItem,
  type CompanyListItem,
  type CompanyLocation,
} from "../../../src/api";
import { Card, Icon, OutlineButton, PrimaryButton, Screen } from "../../../src/chrome";
import { DateInput } from "../../../src/date-input";
import { InventoryCamera } from "../../../src/inventory-camera";
import { OfficeClientSearch, OfficeClientSelectedCard } from "../../../src/office-client-search";
import { pickPdfFile, type PickedPdf } from "../../../src/pick-media";
import { companyLocationOption, SelectMenu } from "../../../src/select-menu";
import { enableScanAudio, playScanBeep } from "../../../src/scan-beep";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { ConfirmActionButton } from "../../../src/confirm-action-button";
import { readToken } from "../../../src/session";
import { stitch, type } from "../../../src/theme";
import { bogotaDateKey, rentalMinEndKey } from "../../../src/time-bogota";

type Step = "setup" | "scan" | "document";

const STEP_SLIDE = 56;
const goBack = () => router.dismissTo("/office/catalogo");

export default function RegistrarEgreso() {
  const [step, setStep] = useState<Step>("setup");
  const [companyId, setCompanyId] = useState("");
  const [selectedClient, setSelectedClient] = useState<CompanyListItem | null>(null);
  const [locations, setLocations] = useState<CompanyLocation[]>([]);
  const [locationId, setLocationId] = useState("");
  const [kind, setKind] = useState<"rent" | "sale">("sale");
  const [startsOn, setStartsOn] = useState(bogotaDateKey);
  const [endsOn, setEndsOn] = useState("");
  const [hasEnd, setHasEnd] = useState(false);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [selected, setSelected] = useState<CheckoutStockItem[]>([]);
  const [camera, setCamera] = useState(false);
  const [manualRows, setManualRows] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [message, setMessage] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [file, setFile] = useState<PickedPdf | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ count: number } | null>(null);
  const uploadedKey = useRef<string | null>(null);
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const saving = useRef(false);
  const reader = useRef<TextInput>(null);
  const stepOpacity = useRef(new Animated.Value(1)).current;
  const stepSlide = useRef(new Animated.Value(0)).current;
  const stepBusy = useRef(false);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      const catalog = await loadCatalogProducts(token);
      setProducts(catalog.products.filter((item) => item.category_id === "impresoras"));
    })().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!companyId) {
      setLocations([]);
      setLocationId("");
      return;
    }
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const company = await loadCompany(token, companyId);
      if (active) {
        setSelectedClient(company.company);
        setLocations(company.locations);
      }
    })().catch((err: Error) => {
      if (active) setError(err.message);
    });
    return () => {
      active = false;
    };
  }, [companyId]);

  useFocusEffect(useCallback(() => () => setCamera(false), []));

  const minimumEnd = rentalMinEndKey(startsOn);
  const datesValid =
    kind === "sale" || (startsOn >= bogotaDateKey() && (!hasEnd || Boolean(endsOn && endsOn >= minimumEnd)));
  const setupReady = Boolean(companyId && datesValid);
  const canSave = Boolean(selected.length && documentNumber.trim() && file && datesValid);

  function productName(productId: string): string {
    return products.find((item) => item.id === productId)?.name ?? "Impresora";
  }

  function locationSummary(): string {
    if (!locationId) return "";
    const loc = locations.find((item) => item.id === locationId);
    if (!loc) return "";
    const opt = companyLocationOption(loc);
    return opt.description ? `${opt.label} · ${opt.description}` : opt.label;
  }

  function onStepShown(next: Step) {
    if (next === "scan") {
      enableScanAudio();
      setCamera(true);
    } else {
      setCamera(false);
    }
  }

  function goStep(next: Step, dir: 1 | -1 = 1) {
    if (stepBusy.current || next === step) return;
    stepBusy.current = true;
    const outX = dir === 1 ? -STEP_SLIDE : STEP_SLIDE;
    const inX = dir === 1 ? STEP_SLIDE : -STEP_SLIDE;
    Animated.parallel([
      Animated.timing(stepSlide, {
        toValue: outX,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(stepOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (!finished) {
        stepBusy.current = false;
        return;
      }
      setStep(next);
      onStepShown(next);
      stepSlide.setValue(inX);
      stepOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(stepSlide, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(stepOpacity, {
          toValue: 1,
          duration: 260,
          useNativeDriver: true,
        }),
      ]).start(() => {
        stepBusy.current = false;
      });
    });
  }

  function pickCompany(row: CompanyListItem) {
    setSelectedClient(row);
    setCompanyId(row.id);
    setLocationId("");
    setError("");
  }

  function clearCompany() {
    setCompanyId("");
    setSelectedClient(null);
    setLocationId("");
    setLocations([]);
  }

  async function addSerial(raw: string, fromCamera = false, manualIndex?: number) {
    const value = raw.trim().toUpperCase();
    if (!value || looking || saving.current) return;
    if (selected.some((row) => row.serial === value)) {
      setMessage(`Ya agregada: ${value}`);
      return;
    }
    if (selected.length >= 100) {
      setMessage("Máximo 100 impresoras por egreso.");
      return;
    }
    setLooking(true);
    setError("");
    setMessage("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const { unit } = await lookupInventorySerial(token, value);
      if (!unit?.serial) throw new Error("Esa serie no está en el inventario.");
      if (unit.retired_at) throw new Error("Esa serie está dada de baja operativa.");
      if (!unit.in_stock) throw new Error("Esa impresora no está en stock (ya salió o está asignada).");
      const model = productName(unit.product_id);
      setSelected((rows) => [...rows, { serial: unit.serial, model }]);
      setMessage(`Agregada: ${unit.serial}`);
      if (!fromCamera) playScanBeep();
      if (manualIndex !== undefined) {
        setManualRows((rows) => rows.filter((_, index) => index !== manualIndex));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo validar la serie.");
      if (fromCamera) {
        enableScanAudio();
        setCamera(true);
      }
      if (manualIndex !== undefined) {
        setManualRows((rows) => rows.filter((_, index) => index !== manualIndex));
      }
    } finally {
      setLooking(false);
    }
  }

  function removeSerial(serial: string) {
    setSelected((rows) => rows.filter((row) => row.serial !== serial));
    setMessage("");
  }

  async function attach() {
    try {
      const next = await pickPdfFile();
      if (!next) return;
      uploadedKey.current = null;
      setFile(next);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo adjuntar el PDF.");
    }
  }

  async function save() {
    if (!canSave || !file || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const documentKey = uploadedKey.current ?? (await uploadCheckoutDocument(token, file.file));
      uploadedKey.current = documentKey;
      const input = {
        serials: selected.map((item) => item.serial).sort(),
        companyId,
        locationId: locationId || null,
        kind,
        startsOn: kind === "rent" ? startsOn : undefined,
        endsOn: kind === "rent" && hasEnd ? endsOn : null,
        documentNumber: documentNumber.trim(),
        documentKey,
      };
      const payload = JSON.stringify(input);
      if (attempt.current?.payload !== payload) attempt.current = { payload, id: randomUUID() };
      const result = await registerPrinterCheckout(token, { ...input, checkoutId: attempt.current.id });
      setSaved({ count: result.count });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el egreso.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <SentSuccessOverlay
        title="Egreso registrado"
        subtitle={saved.count === 1 ? "1 impresora asignada al cliente." : `${saved.count} impresoras asignadas al cliente.`}
        onDone={() => router.replace("/office/catalogo")}
      />
    );
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={goBack} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.secondary}>Inventario</Text>
      </Pressable>
      <Text style={styles.title}>Registrar egreso</Text>

      <View style={styles.stepClip}>
        <Animated.View
          style={[styles.stepPane, { opacity: stepOpacity, transform: [{ translateX: stepSlide }] }]}
        >
      {step === "setup" ? (
        <>
          <Card style={styles.card}>
            {selectedClient ? (
              <OfficeClientSelectedCard company={selectedClient} onClear={clearCompany} />
            ) : (
              <OfficeClientSearch matchOnly hideCountLine onSelect={(_id, row) => pickCompany(row)} />
            )}

            <SelectMenu
              label="Tipo de egreso"
              value={kind}
              options={[
                { id: "sale", label: "Venta" },
                { id: "rent", label: "Alquiler" },
              ]}
              onChange={(value) => {
                if (!busy) setKind(value === "rent" ? "rent" : "sale");
              }}
            />

            {companyId ? (
              <SelectMenu
                label="Sede"
                value={locationId || "unassigned"}
                options={[
                  { id: "unassigned", label: "Sin sede asignada" },
                  ...locations.map((loc) => companyLocationOption(loc)),
                ]}
                onChange={(value) => {
                  if (!busy) setLocationId(value === "unassigned" ? "" : value);
                }}
              />
            ) : (
              <Text style={styles.secondary}>Elige un cliente para asignar la sede.</Text>
            )}

            {kind === "rent" ? (
              <>
                <Text style={styles.secondary}>Inicio del alquiler</Text>
                <DateInput
                  accessibilityLabel="Inicio del alquiler"
                  value={startsOn}
                  min={bogotaDateKey()}
                  onChange={setStartsOn}
                  editable={!busy}
                />
                <View style={styles.row}>
                  <Switch
                    accessibilityLabel="Con fecha de finalización"
                    value={hasEnd}
                    disabled={busy}
                    onValueChange={setHasEnd}
                  />
                  <Text>Con fecha de finalización</Text>
                </View>
                {hasEnd ? (
                  <DateInput
                    accessibilityLabel="Fin del alquiler"
                    value={endsOn}
                    min={minimumEnd}
                    onChange={setEndsOn}
                    editable={!busy}
                  />
                ) : null}
              </>
            ) : null}
          </Card>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            title="Siguiente"
            disabled={!setupReady}
            onPress={() => {
              setError("");
              setMessage("");
              goStep("scan", 1);
            }}
          />
        </>
      ) : null}

      {step === "scan" ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => goStep("setup", -1)}
            style={styles.stepBack}
          >
            <Icon name="arrow-back" size={16} color={stitch.primary} />
            <Text style={styles.stepBackText}>Datos del cliente</Text>
          </Pressable>
          <Card style={styles.card}>
            <Text style={styles.section}>Escanear impresoras</Text>
            <Text style={styles.secondary}>
              {selectedClient?.name ?? "Cliente"} · {kind === "sale" ? "Venta" : "Alquiler"}
              {locationId ? ` · ${locationSummary()}` : ""}
            </Text>
            {camera ? (
              <InventoryCamera
                repeatAfterRemoval
                onClose={() => setCamera(false)}
                onCode={(code) => void addSerial(code, true)}
              />
            ) : (
              <OutlineButton
                title="Abrir cámara"
                onPress={() => {
                  enableScanAudio();
                  Keyboard.dismiss();
                  setCamera(true);
                }}
              />
            )}
            <View style={styles.listHeader}>
              <Text style={styles.section}>Número de serie</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Añadir serie manualmente"
                disabled={looking || manualRows.length >= 5}
                onPress={() => {
                  Keyboard.dismiss();
                  setManualRows((rows) => [...rows, ""]);
                }}
                style={styles.addRow}
              >
                <Icon name="add" size={22} color="#fff" />
              </Pressable>
            </View>
            {manualRows.map((value, index) => (
              <View key={`manual-${index}`} style={[styles.row, index % 2 === 0 ? styles.rowRed : styles.rowWhite]}>
                <TextInput
                  ref={index === manualRows.length - 1 ? reader : undefined}
                  style={styles.inlineInput}
                  value={value}
                  autoFocus={index === manualRows.length - 1}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={150}
                  editable={!looking}
                  placeholder="Escribe el número de serie"
                  onChangeText={(text) => {
                    setManualRows((rows) => rows.map((row, i) => (i === index ? text : row)));
                    if (error) setError("");
                  }}
                  onSubmitEditing={() => void addSerial(value, false, index)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Agregar serie"
                  disabled={looking}
                  onPress={() => void addSerial(value, false, index)}
                >
                  <Icon name="check" size={22} color={stitch.primary} />
                </Pressable>
              </View>
            ))}
            <Text style={styles.section}>En este egreso ({selected.length}/100)</Text>
            {selected.length === 0 ? <Text style={styles.secondary}>Escanea al menos una impresora en stock.</Text> : null}
            {selected.map((item, index) => (
              <View key={item.serial} style={[styles.row, index % 2 === 0 ? styles.rowRed : styles.rowWhite]}>
                <Text style={styles.serial} numberOfLines={2}>
                  {item.model} · {item.serial}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar ${item.serial}`}
                  disabled={busy}
                  onPress={() => removeSerial(item.serial)}
                >
                  <Text style={styles.quitar}>Quitar</Text>
                </Pressable>
              </View>
            ))}
            {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {looking ? <Text style={styles.secondary}>Validando serie…</Text> : null}
          </Card>
          <PrimaryButton
            title="Siguiente"
            disabled={!selected.length || looking}
            onPress={() => {
              setError("");
              goStep("document", 1);
            }}
          />
        </>
      ) : null}

      {step === "document" ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setError("");
              goStep("scan", -1);
            }}
            style={styles.stepBack}
          >
            <Icon name="arrow-back" size={16} color={stitch.primary} />
            <Text style={styles.stepBackText}>Impresoras escaneadas</Text>
          </Pressable>
          <Card style={styles.card}>
            <Text style={styles.metaLine}>
              {selected.length} {selected.length === 1 ? "impresora" : "impresoras"} · {selectedClient?.name ?? "Cliente"}
            </Text>
            <Text style={styles.section}>{kind === "sale" ? "Factura" : "Contrato"}</Text>
            <TextInput
              accessibilityLabel="Número del documento"
              placeholder={kind === "sale" ? "Número de factura" : "Número de contrato"}
              style={styles.input}
              value={documentNumber}
              editable={!busy}
              maxLength={100}
              onChangeText={setDocumentNumber}
            />
            <OutlineButton title="Adjuntar PDF" onPress={busy ? undefined : () => void attach()} />
            {file ? <Text style={styles.secondary}>{file.name}</Text> : null}
          </Card>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <ConfirmActionButton
            title="Confirmar egreso"
            busyTitle="Guardando…"
            busy={busy}
            disabled={busy || !canSave}
            confirm={{
              title: "¿Confirmar egreso?",
              message: "Se registrará la salida de las unidades escaneadas.",
            }}
            onConfirm={() => void save()}
          />
        </>
      ) : null}
        </Animated.View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBack: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, marginBottom: 4 },
  stepBackText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  title: { ...type.headlineLg, color: stitch.onSurface, marginBottom: 8 },
  stepClip: { overflow: "hidden" as const, width: "100%" },
  stepPane: { width: "100%" },
  card: { gap: 12, marginBottom: 12 },
  section: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  secondary: { ...type.labelMd, color: stitch.secondary },
  metaLine: { ...type.bodyMd, color: stitch.secondary },
  input: {
    ...type.bodyMd,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: 12,
    padding: 12,
    color: stitch.onSurface,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  listHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  addRow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.primary,
  },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  rowRed: { backgroundColor: "rgba(183,0,12,0.08)" },
  rowWhite: { backgroundColor: "#fff" },
  serial: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  inlineInput: { ...type.bodyMd, color: stitch.onSurface, flex: 1, paddingVertical: 6 },
  quitar: { color: stitch.primary, fontWeight: "600" },
  error: { color: stitch.error, marginBottom: 8 },
});