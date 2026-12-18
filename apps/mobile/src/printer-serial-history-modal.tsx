import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { loadPrinterMachineHistory, type MachineHistoryItem } from "./api";
import { Card, Icon } from "./chrome";
import { PrinterMachineTimeline } from "./printer-machine-timeline";
import { readToken } from "./session";
import { stitch, type } from "./theme";

/** Solo lectura: historial de inventario / renta / visitas por N/S. */
export function PrinterSerialHistoryModal({
  serial,
  subtitle,
  onClose,
}: {
  serial: string;
  subtitle?: string | null;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<MachineHistoryItem[] | null>(null);
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    let active = true;
    setHistory(null);
    setHistoryError("");
    void (async () => {
      const token = await readToken();
      if (!token) throw new Error("Sesión no válida");
      const result = await loadPrinterMachineHistory(token, serial);
      if (active) setHistory(result.items);
    })().catch((err: unknown) => {
      if (active) setHistoryError(err instanceof Error ? err.message : "No se pudo cargar el historial.");
    });
    return () => {
      active = false;
    };
  }, [serial]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Card style={styles.panel}>
          <View style={styles.panelHeader}>
            <Text style={styles.title} numberOfLines={2}>
              Impresora {serial}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar historial"
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
            >
              <Icon name="close" size={22} color={stitch.onSurface} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {subtitle ? <Text style={styles.meta}>{subtitle}</Text> : null}
            <Text style={styles.sectionTitle}>Historial de la máquina</Text>
            <Text style={styles.hint}>Inventario, alquileres y visitas técnicas de esta serie.</Text>
            {historyError ? <Text style={styles.error}>{historyError}</Text> : null}
            {history === null && !historyError ? <Text style={styles.hint}>Cargando historial…</Text> : null}
            {history ? <PrinterMachineTimeline items={history} /> : null}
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
  sectionTitle: { ...type.headlineMd, color: stitch.onSurface, marginTop: 4 },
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
  meta: { ...type.bodyMd, color: stitch.secondary },
  hint: { ...type.labelMd, color: stitch.secondary },
  error: { color: stitch.primary },
});