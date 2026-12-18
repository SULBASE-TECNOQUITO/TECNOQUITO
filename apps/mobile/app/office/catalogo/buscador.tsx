import { useCallback, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadCatalogProduct, lookupInventorySerial } from "../../../src/api";
import { Card, Icon, OutlineButton, Screen } from "../../../src/chrome";
import { InventoryCamera } from "../../../src/inventory-camera";
import { PrinterSerialHistoryModal } from "../../../src/printer-serial-history-modal";
import { enableScanAudio, playScanBeep } from "../../../src/scan-beep";
import { readToken } from "../../../src/session";
import { stitch, type } from "../../../src/theme";

export default function CatalogoBuscador() {
  const [camera, setCamera] = useState(true);
  const [manualRows, setManualRows] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const [historySerial, setHistorySerial] = useState<string | null>(null);
  const [historySubtitle, setHistorySubtitle] = useState<string | null>(null);
  const reader = useRef<TextInput>(null);

  useFocusEffect(
    useCallback(() => {
      if (!historySerial) {
        enableScanAudio();
        setCamera(true);
      }
      return () => setCamera(false);
    }, [historySerial]),
  );

  async function openHistory(serialRaw: string, fromCamera = false, manualIndex?: number) {
    const value = serialRaw.trim().toUpperCase();
    if (!value || looking) return;
    setCamera(false);
    setLooking(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const { unit } = await lookupInventorySerial(token, value);
      if (!unit?.serial) {
        throw new Error("No encontramos esa serie en el inventario.");
      }
      let subtitle: string | null = null;
      try {
        const { product } = await loadCatalogProduct(token, unit.product_id);
        subtitle = product.name;
      } catch {
        subtitle = null;
      }
      setHistorySubtitle(subtitle);
      setHistorySerial(unit.serial);
      if (!fromCamera) playScanBeep();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo buscar la serie.");
      if (manualIndex !== undefined) {
        setManualRows((rows) => rows.filter((_, index) => index !== manualIndex));
      }
      if (fromCamera) {
        enableScanAudio();
        setCamera(true);
      }
    } finally {
      setLooking(false);
    }
  }

  function closeHistory() {
    setHistorySerial(null);
    setHistorySubtitle(null);
    setError("");
    enableScanAudio();
    setCamera(true);
  }

  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.navigate("/office/catalogo")}
        style={styles.back}
      >
        <Icon name="arrow-back" size={16} color={stitch.primary} />
        <Text style={styles.backText}>Volver a inventario</Text>
      </Pressable>

      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>
          Buscador
        </Text>
        <Text style={styles.meta}>Escanea o escribe el N/S para ver el historial completo de la máquina.</Text>
        {camera && !historySerial ? (
          <InventoryCamera onClose={() => setCamera(false)} onCode={(code) => void openHistory(code, true)} />
        ) : !historySerial ? (
          <OutlineButton
            title="Abrir cámara"
            onPress={() => {
              enableScanAudio();
              Keyboard.dismiss();
              setCamera(true);
            }}
          />
        ) : null}

        {!historySerial ? (
          <>
            <View style={styles.listHeader}>
              <Text style={styles.label}>Número de serie</Text>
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
              <View key={`manual-${index}`} style={[styles.row, index % 2 === 0 ? styles.rowTint : styles.rowWhite]}>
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
                  onSubmitEditing={() => void openHistory(value, false, index)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Buscar serie"
                  disabled={looking}
                  onPress={() => void openHistory(value, false, index)}
                >
                  <Icon name="search" size={22} color={stitch.primary} />
                </Pressable>
              </View>
            ))}
          </>
        ) : null}

        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {looking ? <Text style={styles.meta}>Buscando…</Text> : null}
      </Card>

      {historySerial ? (
        <PrinterSerialHistoryModal serial={historySerial} subtitle={historySubtitle} onClose={closeHistory} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, marginBottom: 8 },
  backText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
  card: { gap: 12 },
  title: { ...type.headlineMd, color: stitch.onSurface },
  meta: { ...type.bodyMd, color: stitch.secondary },
  label: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  listHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  addRow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.primary,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8 },
  rowTint: { backgroundColor: stitch.surfaceContainerHigh },
  rowWhite: { backgroundColor: stitch.surfaceContainerLowest },
  inlineInput: { flex: 1, minHeight: 40, paddingHorizontal: 10, fontSize: 15, color: stitch.onSurface },
  error: { color: stitch.primary, fontWeight: "600" },
});