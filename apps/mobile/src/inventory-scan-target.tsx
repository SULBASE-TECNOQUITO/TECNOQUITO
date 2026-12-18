import { StyleSheet, Text, View } from "react-native";
import { space, type } from "./theme";

export const inventoryBarcodeFormats = {
  code128: "CODE_128", code39: "CODE_39", ean13: "EAN_13",
  upc_a: "UPC_A", datamatrix: "DATA_MATRIX", qr: "QR_CODE",
} as const;

export const scanPreviewHeight = 280;
const aimHeight = 72;
const aimWidthRatio = 0.84;

export function isScanInAim(points: readonly { x: number; y: number }[], width: number, height = scanPreviewHeight) {
  const valid = points.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  if (!valid.length) return true;
  const x = valid.reduce((sum, point) => sum + point.x, 0) / valid.length;
  const y = valid.reduce((sum, point) => sum + point.y, 0) / valid.length;
  return Math.abs(x - width / 2) <= width * aimWidthRatio / 2 && Math.abs(y - height / 2) <= aimHeight / 2;
}

export function InventoryScanTarget() {
  return (
    <View pointerEvents="none" style={styles.overlay}>
      <View style={styles.aim} />
      <Text style={styles.label}>Centra un solo código</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", paddingTop: (scanPreviewHeight - aimHeight) / 2 },
  aim: { height: aimHeight, width: `${aimWidthRatio * 100}%`, borderWidth: 2, borderColor: "#fff", borderRadius: 12 },
  label: { ...type.labelSm, marginTop: space.sm, paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: 8, backgroundColor: "#111", color: "#fff" },
});
