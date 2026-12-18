import { useCallback, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  ApiError,
  lookupActivePrinterRental,
  lookupInventorySerial,
  type ActivePrinterRental,
  type PrinterInventoryUnit,
} from "../../../src/api";
import { Card, Icon, OutlineButton, Screen } from "../../../src/chrome";
import { InventoryCamera } from "../../../src/inventory-camera";
import { PrinterRentalDetail } from "../../../src/printer-rental-detail";
import { enableScanAudio, playScanBeep } from "../../../src/scan-beep";
import { readToken } from "../../../src/session";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { stitch, type } from "../../../src/theme";

function unitFromActive(rental: ActivePrinterRental): PrinterInventoryUnit {
  return {
    serial: rental.serial,
    rental_id: rental.rental_id,
    kind: rental.kind,
    in_stock: 0,
    received_at: null,
    received_by: null,
    company_name: rental.company_name,
    location_label: rental.location_label,
    starts_on: rental.starts_on,
    ends_on: rental.ends_on,
    assigned_at: rental.assigned_at,
    assigned_by: rental.assigned_by_name,
    linked_at: null,
    linked_by: null,
  };
}

export default function CatalogoCicloImpresora() {
  const [unit, setUnit] = useState<PrinterInventoryUnit | null>(null);
  const [camera, setCamera] = useState(true);
  const [manualRows, setManualRows] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ kind: "renew" | "return"; serial: string } | null>(null);
  const reader = useRef<TextInput>(null);

  useFocusEffect(useCallback(() => {
    if (!unit && !saved) {
      enableScanAudio();
      setCamera(true);
    }
    return () => setCamera(false);
  }, [unit, saved]));

  async function lookupError(token: string, serial: string): Promise<string> {
    const { unit } = await lookupInventorySerial(token, serial);
    if (unit?.serial) {
      if (unit.in_stock) {
        return `La serie ${unit.serial} está En stock en bodega. Aquí solo renuevas o devuelves equipos asignados a un cliente.`;
      }
      return `La serie ${unit.serial} no tiene una asignación activa de renta o compra. Revisa Inventario por artículos o el Buscador.`;
    }
    return "No encontramos esa serie en el inventario.";
  }

  async function confirmSerial(raw: string, fromCamera = false, manualIndex?: number) {
    const value = raw.trim().toUpperCase();
    if (!value || looking) return;
    setCamera(false);
    setLooking(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      let rental: ActivePrinterRental;
      try {
        ({ rental } = await lookupActivePrinterRental(token, value));
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          throw new Error(await lookupError(token, value));
        }
        throw err;
      }
      setUnit(unitFromActive(rental));
      if (!fromCamera) playScanBeep();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo validar la serie.");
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

  if (saved) {
    return (
      <SentSuccessOverlay
        title={saved.kind === "return" ? "Devolución registrada" : "Alquiler renovado"}
        subtitle={saved.kind === "return"
          ? `La impresora ${saved.serial} volvió a En stock.`
          : "El nuevo vencimiento quedó guardado en el historial."}
        onDone={() => router.replace("/office/catalogo")}
      />
    );
  }

  if (unit) {
    return (
      <PrinterRentalDetail
        key={unit.serial}
        unit={unit}
        onClose={() => {
          setUnit(null);
          setError("");
          enableScanAudio();
          setCamera(true);
        }}
        onSuccess={(kind) => setSaved({ kind, serial: unit.serial })}
      />
    );
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.replace("/office/catalogo")} style={styles.back}>
        <Icon name="arrow-back" size={16} color={stitch.primary} />
        <Text style={styles.backText}>Volver a inventario</Text>
      </Pressable>
      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Renovaciones y devoluciones</Text>
        <Text style={styles.meta}>Escanea el N/S de la impresora en renta o comprada por un cliente.</Text>
        {camera ? (
          <InventoryCamera onClose={() => setCamera(false)} onCode={(code) => { void confirmSerial(code, true); }} />
        ) : (
          <OutlineButton title="Abrir cámara" onPress={() => { enableScanAudio(); Keyboard.dismiss(); setCamera(true); }} />
        )}
        <View style={styles.listHeader}>
          <Text style={styles.label}>Número de serie</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Añadir serie manualmente" disabled={looking || manualRows.length >= 5}
            onPress={() => { Keyboard.dismiss(); setManualRows((rows) => [...rows, ""]); }} style={styles.addRow}>
            <Icon name="add" size={22} color="#fff" />
          </Pressable>
        </View>
        {manualRows.map((value, index) => (
          <View key={`manual-${index}`} style={[styles.row, index % 2 === 0 ? styles.rowTint : styles.rowWhite]}>
            <TextInput ref={index === manualRows.length - 1 ? reader : undefined} style={styles.inlineInput}
              value={value} autoFocus={index === manualRows.length - 1} autoCapitalize="characters" autoCorrect={false}
              maxLength={150} editable={!looking} placeholder="Escribe el número de serie"
              onChangeText={(text) => {
                setManualRows((rows) => rows.map((row, i) => i === index ? text : row));
                if (error) setError("");
              }}
              onSubmitEditing={() => void confirmSerial(value, false, index)} />
            <Pressable accessibilityRole="button" accessibilityLabel="Confirmar número de serie" disabled={looking}
              onPress={() => void confirmSerial(value, false, index)}>
              <Icon name="check" size={22} color={stitch.primary} />
            </Pressable>
          </View>
        ))}
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {looking ? <Text style={styles.meta}>Validando serie…</Text> : null}
      </Card>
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
    width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: stitch.primary,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8 },
  rowTint: { backgroundColor: stitch.surfaceContainerHigh },
  rowWhite: { backgroundColor: stitch.surfaceContainerLowest },
  inlineInput: { flex: 1, minHeight: 40, paddingHorizontal: 10, fontSize: 15, color: stitch.onSurface },
  error: { color: stitch.primary, fontWeight: "600" },
});