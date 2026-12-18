import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { DateInput } from "./date-input";
import {
  loadPrinterLastCounters,
  loadPrinterMachineHistory,
  updatePrinterRental,
  uploadReturnReceiptPhoto,
  type MachineHistoryItem,
  type PrinterInventoryUnit,
} from "./api";
import {
  MAX_RECEIPT_PHOTOS,
  receiptDraftFromLast,
  type LastCounterReadings,
  type ReturnReceiptMode,
  validateReturnReceipt,
} from "./printer-counter-rules";
import { CatalogOptionCards } from "./catalog-option-cards";
import { Card, Icon } from "./chrome";
import { openCheckoutDocument } from "./open-checkout-document";
import { pickPhotos } from "./pick-media";
import { PrinterMachineTimeline } from "./printer-machine-timeline";
import { PrinterReturnReceiptFields, type ReturnReceiptDraft } from "./printer-return-receipt-fields";
import { SelectMenu } from "./select-menu";
import { ConfirmActionButton } from "./confirm-action-button";
import { readToken } from "./session";
import { stitch, type } from "./theme";
import { bogotaDateKey, formatBogotaDateTime, formatBogotaFullDate, renewMinEndKey, rentalPeriodLabel } from "./time-bogota";

export function PrinterRentalDetail({ unit, onClose, onSuccess }: {
  unit: PrinterInventoryUnit;
  onClose: () => void;
  onSuccess: (kind: "renew" | "return") => void;
}) {
  const [history, setHistory] = useState<MachineHistoryItem[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [action, setAction] = useState<"renew" | "return" | null>(null);
  const [hasEnd, setHasEnd] = useState(Boolean(unit.ends_on));
  const [endsOn, setEndsOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photoHeaders, setPhotoHeaders] = useState<Record<string, string>>();
  const emptyReceipt = (): ReturnReceiptDraft => ({
    counterBn: "", counterColor: "", observations: "", photoKeys: [], counterCorrection: false,
  });
  const [receipt, setReceipt] = useState<ReturnReceiptDraft>(emptyReceipt);
  const [lastCounters, setLastCounters] = useState<LastCounterReadings | null>(null);
  const [receiptMode, setReceiptMode] = useState<ReturnReceiptMode | null>(null);
  const saving = useRef(false);

  function beginRenew() {
    setError("");
    setLastCounters(null);
    setReceiptMode(null);
    setReceipt(emptyReceipt());
    setAction("renew");
  }

  function beginReturn() {
    setError("");
    setLastCounters(null);
    setReceiptMode(null);
    setReceipt(emptyReceipt());
    setAction("return");
  }

  async function pickReceiptMode(mode: ReturnReceiptMode) {
    setError("");
    setReceiptMode(mode);
    if (mode === "without_report") {
      setLastCounters(null);
      setReceipt(emptyReceipt());
      return;
    }
    let last: LastCounterReadings | null = null;
    try {
      const token = await readToken();
      if (token) last = await loadPrinterLastCounters(token, unit.serial);
    } catch {
      last = null;
    }
    setLastCounters(last);
    setReceipt(last ? receiptDraftFromLast(last) : emptyReceipt());
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const result = await loadPrinterMachineHistory(token, unit.serial);
      if (active) setHistory(result.items);
    })().catch((err: unknown) => {
      if (active) setHistoryError(err instanceof Error ? err.message : "No se pudo cargar el historial.");
    });
    return () => { active = false; };
  }, [unit.serial]);

  async function addReceiptPhotos() {
    if (!unit.rental_id || busy) return;
    setBusy(true);
    setError("");
    try {
      const photos = await pickPhotos(MAX_RECEIPT_PHOTOS - receipt.photoKeys.length);
      if (!photos.length) return;
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      if (Platform.OS !== "web") setPhotoHeaders({ Authorization: `Bearer ${token}` });
      const keys: string[] = [];
      for (const photo of photos) {
        keys.push(await uploadReturnReceiptPhoto(token, unit.rental_id, photo.file, photo.contentType));
      }
      setReceipt((prev) => ({ ...prev, photoKeys: [...prev.photoKeys, ...keys] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron subir las fotos.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!action || !unit.rental_id || saving.current) return;
    if (action === "renew" && hasEnd && endsOn.trim() && endsOn < minRenewEnd) {
      setError(`Elige una fecha igual o posterior a ${minRenewEnd}.`);
      return;
    }
    const receiptError = validateReturnReceipt(receipt, lastCounters, receiptMode);
    if (receiptError) {
      setError(receiptError);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const kind = action;
      await updatePrinterRental(token, unit.rental_id, kind === "return" ? {
        type: "return",
        photos: receipt.photoKeys,
        observations: receipt.observations.trim(),
        counterBn: receipt.counterBn.trim() ? Number(receipt.counterBn) : null,
        counterColor: receipt.counterColor.trim() ? Number(receipt.counterColor) : null,
        counterCorrection: receipt.counterCorrection,
        receiptMode: receiptMode ?? "with_report",
      } : {
        type: "renew",
        endsOn: hasEnd && endsOn.trim() ? endsOn.trim() : null,
        previousEndsOn: unit.ends_on,
        photos: receipt.photoKeys,
        observations: receipt.observations.trim(),
        counterBn: receipt.counterBn.trim() ? Number(receipt.counterBn) : null,
        counterColor: receipt.counterColor.trim() ? Number(receipt.counterColor) : null,
        counterCorrection: receipt.counterCorrection,
        receiptMode: receiptMode ?? "with_report",
      });
      onSuccess(kind);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el alquiler.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const close = () => { if (!saving.current) onClose(); };

  const today = bogotaDateKey();
  const expired = Boolean(unit.ends_on && unit.ends_on < today);
  const minRenewEnd = renewMinEndKey(unit.ends_on);
  const renewEndTooEarly = action === "renew" && hasEnd && endsOn.trim() !== "" && endsOn < minRenewEnd;
  const receiptValidationError = receiptMode
    ? validateReturnReceipt(receipt, lastCounters, receiptMode)
    : null;
  const slideBlocked = Boolean(receiptValidationError)
    || (action === "renew" && renewEndTooEarly)
    || ((action === "renew" || action === "return") && !receiptMode);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <Card style={styles.panel}>
          <View style={styles.panelHeader}>
            <Text style={styles.title} numberOfLines={2}>Impresora {unit.serial}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar detalle"
              onPress={close}
              disabled={busy}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
            >
              <Icon name="close" size={22} color={stitch.onSurface} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {unit.company_name ? (
              <Text style={styles.meta}>{unit.company_name} · {unit.location_label ?? "Sin sede asignada"}</Text>
            ) : null}
            {unit.checkout_id ? (
              <Pressable accessibilityRole="link" onPress={() => {
                if (!unit.checkout_id) return;
                onClose();
                router.push({ pathname: "/office/catalogo/egresos/[id]", params: { id: unit.checkout_id } });
              }}>
                <Text style={styles.dateTime}>Ver egreso y documento</Text>
              </Pressable>
            ) : unit.document_key ? (
              <Pressable accessibilityRole="link" onPress={() => {
                void openCheckoutDocument(unit.document_key!).catch(() => setError("No se pudo abrir el PDF."));
              }}>
                <Text style={styles.dateTime}>{unit.kind === "sale" ? "Factura" : "Contrato"} {unit.document_number} · Abrir PDF</Text>
              </Pressable>
            ) : null}
            {unit.kind === "sale" ? (
              <Text style={styles.body}>
                Compra registrada el{" "}
                {unit.assigned_at ? <Text style={styles.dateTime}>{formatBogotaDateTime(unit.assigned_at)}</Text> : unit.starts_on}
                . Puedes registrar la devolución a bodega si el equipo regresa; no se renueva.
              </Text>
            ) : null}
            {unit.kind === "rent" ? (
              <Text style={styles.body}>
                {rentalPeriodLabel(unit.starts_on, unit.ends_on)}
                {expired ? " Sigue activo hasta renovar o devolver." : ""}
              </Text>
            ) : null}
            {unit.kind === "rent" && !action ? (
              <CatalogOptionCards options={[
                { title: "Renovar alquiler", icon: "autorenew", onPress: () => { beginRenew(); } },
                { title: "Registrar devolución", icon: "keyboard-return", onPress: () => { beginReturn(); } },
              ]} />
            ) : null}
            {unit.kind === "sale" && !action ? (
              <CatalogOptionCards options={[
                { title: "Registrar devolución", icon: "keyboard-return", onPress: () => { beginReturn(); } },
              ]} />
            ) : null}
            {action === "renew" && !receiptMode ? (
              <>
                <Text style={styles.hint}>Elige cómo registrar la renovación.</Text>
                <CatalogOptionCards options={[
                  { title: "Con informe", icon: "article", onPress: () => { void pickReceiptMode("with_report"); } },
                  { title: "Sin informe", icon: "short-text", onPress: () => { void pickReceiptMode("without_report"); } },
                ]} />
              </>
            ) : null}
            {action === "return" && !receiptMode ? (
              <>
                <Text style={styles.hint}>Elige cómo registrar la devolución en bodega.</Text>
                <CatalogOptionCards options={[
                  { title: "Con informe", icon: "article", onPress: () => { void pickReceiptMode("with_report"); } },
                  { title: "Sin informe", icon: "short-text", onPress: () => { void pickReceiptMode("without_report"); } },
                ]} />
              </>
            ) : null}
            {action === "renew" && receiptMode ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Volver a tipo de renovación"
                  onPress={() => { setReceiptMode(null); setReceipt(emptyReceipt()); setError(""); }}
                  style={styles.backLink}
                >
                  <Icon name="arrow-back" size={16} color={stitch.primary} />
                  <Text style={styles.backLinkText}>Cambiar tipo de renovación</Text>
                </Pressable>
                <SelectMenu label="Nuevo vencimiento" value={hasEnd ? "dated" : "open"} options={[
                  { id: "dated", label: "Con fecha de finalización" }, { id: "open", label: "Sin fecha de finalización" },
                ]} onChange={(id) => setHasEnd(id === "dated")} />
                {hasEnd ? (
                  <View style={styles.fieldBlock}>
                    <Text style={styles.fieldLabel}>Nueva fecha de finalización</Text>
                    <DateInput accessibilityLabel="Nueva fecha de finalización" value={endsOn} min={minRenewEnd}
                      onChange={setEndsOn} editable={!busy} />
                    <Text style={styles.hint}>
                      {expired
                        ? `Vencido: el nuevo plazo cuenta desde hoy; mínimo hasta ${formatBogotaFullDate(minRenewEnd)}.`
                        : `Mínimo hasta ${formatBogotaFullDate(minRenewEnd)}.`}
                    </Text>
                    {renewEndTooEarly ? (
                      <Text style={styles.error}>Elige una fecha igual o posterior a {minRenewEnd}.</Text>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.hint}>El alquiler quedará sin fecha de finalización.</Text>
                )}
                <PrinterReturnReceiptFields
                  sectionTitle={receiptMode === "with_report" ? "Lectura al renovar" : "Renovación sin informe"}
                  variant={receiptMode === "without_report" ? "minimal" : "full"}
                  draft={receipt}
                  onChange={setReceipt}
                  onAddPhotos={addReceiptPhotos}
                  photoHeaders={photoHeaders}
                  busy={busy}
                  lastCounters={lastCounters}
                  onCounterBlock={(message) => setError(message ?? "")}
                />
              </>
            ) : null}
            {action === "return" && receiptMode ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Volver a tipo de devolución"
                  onPress={() => { setReceiptMode(null); setReceipt(emptyReceipt()); setError(""); }}
                  style={styles.backLink}
                >
                  <Icon name="arrow-back" size={16} color={stitch.primary} />
                  <Text style={styles.backLinkText}>Cambiar tipo de devolución</Text>
                </Pressable>
                <PrinterReturnReceiptFields
                  sectionTitle={receiptMode === "with_report" ? "Recepción en bodega" : "Devolución sin informe"}
                  variant={receiptMode === "without_report" ? "minimal" : "full"}
                  draft={receipt}
                  onChange={setReceipt}
                  onAddPhotos={addReceiptPhotos}
                  photoHeaders={photoHeaders}
                  busy={busy}
                  lastCounters={lastCounters}
                  onCounterBlock={(message) => setError(message ?? "")}
                />
              </>
            ) : null}
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
            {action === "renew" && receiptMode ? (
              <ConfirmActionButton
                title="Confirmar renovación"
                busyTitle="Guardando…"
                busy={busy}
                disabled={busy || slideBlocked}
                confirm={{
                  title: "¿Confirmar renovación?",
                  message: "Se registrará la renovación del alquiler con los datos del acta.",
                }}
                onConfirm={() => void save()}
              />
            ) : null}
            {action === "return" && receiptMode ? (
              <ConfirmActionButton
                title="Confirmar devolución"
                busyTitle="Registrando…"
                busy={busy}
                disabled={busy || slideBlocked}
                confirm={{
                  title: "¿Confirmar devolución?",
                  message: "Se cerrará el alquiler de esta máquina.",
                  destructive: true,
                }}
                onConfirm={() => void save()}
              />
            ) : null}
            {!action ? (
              <>
                <Text style={styles.title}>Historial de la máquina</Text>
                <Text style={styles.hint}>Inventario, alquileres y visitas técnicas de esta serie.</Text>
                {historyError ? <Text style={styles.error}>{historyError}</Text>
                  : history === null ? <Text>Cargando historial…</Text>
                  : <PrinterMachineTimeline items={history} />}
              </>
            ) : null}
          </ScrollView>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "#0007" },
  panel: { width: "100%", maxWidth: 560, maxHeight: "90%", padding: 0, overflow: "hidden" },
  panelHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  title: { ...type.headlineMd, color: stitch.onSurface, flex: 1 },
  closeBtn: {
    marginTop: 2,
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  closeBtnPressed: { opacity: 0.65, backgroundColor: stitch.surfaceContainerLow },
  content: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  fieldBlock: { gap: 6, width: "100%", alignSelf: "stretch" },
  fieldLabel: { ...type.labelMd, fontWeight: "600", color: stitch.onSurface },
  body: { ...type.bodyMd, color: stitch.onSurface },
  meta: { ...type.bodyMd, color: stitch.secondary },
  hint: { ...type.labelMd, color: stitch.secondary },
  dateTime: { color: stitch.dateTimeTint },
  backLink: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  backLinkText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  error: { color: stitch.primary },
});
