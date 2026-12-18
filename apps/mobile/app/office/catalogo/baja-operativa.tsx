import { randomUUID } from "expo-crypto";
import { useCallback, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  loadRetireEligibility,
  registerOperationalRetire,
  uploadRetirePhoto,
  type RetireEligibility,
  type RetireReasonCode,
} from "../../../src/api";
import { Card, Icon, OutlineButton, Screen } from "../../../src/chrome";
import { InventoryCamera } from "../../../src/inventory-camera";
import { pickPhotos } from "../../../src/pick-media";
import { MAX_RECEIPT_PHOTOS } from "../../../src/printer-counter-rules";
import { SelectMenu } from "../../../src/select-menu";
import { enableScanAudio, playScanBeep } from "../../../src/scan-beep";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { ConfirmActionButton } from "../../../src/confirm-action-button";
import { readToken } from "../../../src/session";
import { stitch, type } from "../../../src/theme";

const REASON_OPTIONS: { id: RetireReasonCode; label: string }[] = [
  { id: "danio_fisico", label: "Daño físico / no reparable" },
  { id: "obsolescencia", label: "Obsolescencia / sin repuestos" },
  { id: "perdida_robo", label: "Pérdida o robo" },
  { id: "costo_reparable", label: "Reparación no viable (costo)" },
  { id: "otro", label: "Otro (describe en detalle)" },
];

export default function BajaOperativa() {
  const [camera, setCamera] = useState(true);
  const [manual, setManual] = useState("");
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const [unit, setUnit] = useState<RetireEligibility | null>(null);
  const [reasonCode, setReasonCode] = useState<RetireReasonCode>("danio_fisico");
  const [observations, setObservations] = useState("");
  const [photoKeys, setPhotoKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [savedSerial, setSavedSerial] = useState("");
  const retireId = useRef(randomUUID());
  const saving = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!unit && !savedSerial) {
        enableScanAudio();
        setCamera(true);
      }
      return () => setCamera(false);
    }, [unit, savedSerial]),
  );

  function resetFlow() {
    setUnit(null);
    setManual("");
    setObservations("");
    setPhotoKeys([]);
    setReasonCode("danio_fisico");
    setError("");
    retireId.current = randomUUID();
    enableScanAudio();
    setCamera(true);
  }

  async function resolveSerial(raw: string, fromCamera = false) {
    const value = raw.trim().toUpperCase();
    if (!value || looking || saving.current) return;
    setCamera(false);
    setLooking(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const { unit: next } = await loadRetireEligibility(token, value);
      setUnit(next);
      setPhotoKeys([]);
      retireId.current = randomUUID();
      if (!fromCamera) playScanBeep();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo validar la serie.");
      if (fromCamera) {
        enableScanAudio();
        setCamera(true);
      }
    } finally {
      setLooking(false);
    }
  }

  async function addPhotos() {
    if (busy || photoKeys.length >= MAX_RECEIPT_PHOTOS) return;
    setBusy(true);
    setError("");
    try {
      const photos = await pickPhotos(MAX_RECEIPT_PHOTOS - photoKeys.length);
      if (!photos.length) return;
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const keys: string[] = [];
      for (const photo of photos) {
        const key = await uploadRetirePhoto(token, retireId.current, photo.file, photo.contentType);
        keys.push(key);
      }
      setPhotoKeys((current) => [...current, ...keys]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron subir las fotos.");
    } finally {
      setBusy(false);
    }
  }

  const needsDetail = reasonCode === "otro";
  const canConfirm = Boolean(
    unit &&
      photoKeys.length > 0 &&
      (!needsDetail || observations.trim().length >= 10),
  );

  async function confirm() {
    if (!unit || !canConfirm || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      await registerOperationalRetire(token, {
        retireId: retireId.current,
        serial: unit.serial,
        reasonCode,
        observations: observations.trim(),
        photos: photoKeys,
      });
      setSavedSerial(unit.serial);
      setCamera(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar la baja.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (savedSerial) {
    return (
      <SentSuccessOverlay
        title="Baja operativa registrada"
        subtitle={`La serie ${savedSerial} ya no está disponible para egreso ni asignación.`}
        onDone={() => router.replace("/office/catalogo")}
      />
    );
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/office/catalogo")} style={styles.back}>
        <Icon name="arrow-back" size={16} color={stitch.primary} />
        <Text style={styles.backText}>Volver a inventario</Text>
      </Pressable>

      {!unit ? (
        <Card style={styles.card}>
          <View style={styles.hero}>
            <View style={styles.heroIcon} accessibilityLabel="Equipo fuera de servicio">
              <Icon name="smart-toy" size={32} color={stitch.primary} />
            </View>
            <Text style={styles.title}>Baja operativa</Text>
            <Text style={styles.meta}>
              Retira del parque activo una impresora en bodega o devuelta por un cliente. El número de serie y el historial se conservan.
            </Text>
          </View>
          {camera ? (
            <InventoryCamera onClose={() => setCamera(false)} onCode={(code) => void resolveSerial(code, true)} />
          ) : (
            <OutlineButton title="Abrir cámara" onPress={() => { enableScanAudio(); setCamera(true); }} />
          )}
          <Text style={styles.label}>Número de serie</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.input}
              value={manual}
              autoCapitalize="characters"
              placeholder="Escribe el N/S"
              onChangeText={setManual}
              onSubmitEditing={() => void resolveSerial(manual)}
            />
            <Pressable accessibilityRole="button" onPress={() => void resolveSerial(manual)} disabled={looking}>
              <Icon name="search" size={24} color={stitch.primary} />
            </Pressable>
          </View>
          {looking ? <Text style={styles.meta}>Validando…</Text> : null}
        </Card>
      ) : (
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Card style={styles.card}>
            <Text style={styles.title}>Serie {unit.serial}</Text>
            <Text style={styles.meta}>{unit.productName}</Text>
            <Text style={styles.meta}>
              {unit.inStock
                ? "En stock en bodega"
                : unit.rental
                  ? `${unit.rental.kind === "sale" ? "Compra" : "Alquiler"} activo · ${unit.rental.companyName}${
                      unit.rental.locationLabel ? ` · ${unit.rental.locationLabel}` : ""
                    }`
                  : "—"}
            </Text>
            {unit.rental ? (
              <Text style={styles.hint}>Se cerrará la asignación al cliente y no volverá a stock.</Text>
            ) : null}
            <Pressable accessibilityRole="button" onPress={resetFlow} style={styles.changeSerial}>
              <Text style={styles.changeSerialText}>Escanear otra serie</Text>
            </Pressable>
          </Card>

          <Card style={styles.card}>
            <SelectMenu
              label="Motivo de baja"
              value={reasonCode}
              options={REASON_OPTIONS}
              onChange={(id) => setReasonCode(id as RetireReasonCode)}
            />
            <Text style={styles.label}>Detalle (opcional salvo “Otro”)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              multiline
              value={observations}
              onChangeText={setObservations}
              placeholder="Qué pasó, estado del equipo, referencia interna…"
              maxLength={2000}
            />
            <Text style={styles.label}>Evidencia fotográfica ({photoKeys.length}/{MAX_RECEIPT_PHOTOS})</Text>
            <Text style={styles.hint}>Mínimo 1 foto: etiqueta N/S, daño visible o acta si aplica.</Text>
            <OutlineButton title="Añadir fotos" onPress={busy ? undefined : () => void addPhotos()} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <ConfirmActionButton
              title="Confirmar baja operativa"
              busyTitle="Guardando…"
              busy={busy}
              disabled={busy || !canConfirm}
              confirm={{
                title: "¿Dar de baja esta unidad?",
                message: "La unidad quedará fuera de operación en inventario. Esta acción no se puede deshacer desde aquí.",
                destructive: true,
              }}
              onConfirm={() => void confirm()}
            />
          </Card>
        </ScrollView>
      )}

      {!unit && error ? <Text style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, marginBottom: 8 },
  backText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  card: { gap: 12 },
  hero: { alignItems: "center", gap: 8 },
  heroIcon: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: stitch.errorContainer,
  },
  title: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  meta: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
  hint: { ...type.labelSm, color: stitch.secondary },
  label: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  manualRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    flex: 1,
    ...type.bodyMd,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: 12,
    padding: 12,
    color: stitch.onSurface,
  },
  textArea: { minHeight: 96, textAlignVertical: "top" },
  form: { gap: 12, paddingBottom: 24 },
  changeSerial: { alignSelf: "flex-start" },
  changeSerialText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  error: { color: stitch.error, fontWeight: "600", marginTop: 8 },
});