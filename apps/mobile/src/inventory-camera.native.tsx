import { CameraView, useCameraPermissions, type BarcodeScanningResult, type BarcodeType } from "expo-camera";
import { AndroidHaptics, performAndroidHapticsAsync } from "expo-haptics";
import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, OutlineButton } from "./chrome";
import type { InventoryCameraProps } from "./inventory-camera";
import { createStableInventoryScan } from "./inventory-scan-gate";
import { inventoryBarcodeFormats, InventoryScanTarget, isScanInAim, scanPreviewHeight } from "./inventory-scan-target";
import { enableScanAudio, playScanBeep } from "./scan-beep";
import { space, stitch, type } from "./theme";

// Expo maps UPC-A to EAN-13 on iOS.
const barcodeTypes = (Object.keys(inventoryBarcodeFormats) as BarcodeType[])
  .filter((format) => Platform.OS === "android" || format !== "upc_a");
const barcodeScannerSettings = { barcodeTypes };

function isInAim({ bounds, cornerPoints }: BarcodeScanningResult, width: number) {
  if (cornerPoints?.length) return isScanInAim(cornerPoints, width);
  if (bounds?.size.width > 0 && bounds?.size.height > 0) {
    return isScanInAim([{
      x: bounds.origin.x + bounds.size.width / 2,
      y: bounds.origin.y + bounds.size.height / 2,
    }], width);
  }
  return true;
}

export function InventoryCamera({ onCode, onClose, repeatAfterRemoval = false }: InventoryCameraProps) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [appActive, setAppActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const [previewWidth, setPreviewWidth] = useState(0);
  const focused = useIsFocused();
  const acceptCode = useMemo(() => createStableInventoryScan(repeatAfterRemoval), [repeatAfterRemoval]);

  useEffect(() => {
    enableScanAudio();
    const subscription = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
      if (state === "active") void getPermission().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [getPermission]);

  async function allowCamera() {
    setOpening(true);
    setError("");
    try {
      if (permission?.canAskAgain === false) await Linking.openSettings();
      else await requestPermission();
    } catch {
      setError("No se pudo solicitar acceso a la cámara.");
    } finally {
      setOpening(false);
    }
  }

  function handleCode(result: BarcodeScanningResult) {
    if (focused && appActive && previewWidth > 0 && isInAim(result, previewWidth) && acceptCode(result.data, result.type)) {
      if (onCode(result.data) === false) return;
      playScanBeep();
      if (Platform.OS === "android") {
        void performAndroidHapticsAsync(AndroidHaptics.Clock_Tick).catch(() => undefined);
      }
    }
  }

  return (
    <View style={styles.preview} onLayout={({ nativeEvent }) => setPreviewWidth(nativeEvent.layout.width)}>
      {permission?.granted && focused && appActive && !error ? (
        <>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={barcodeScannerSettings}
            onBarcodeScanned={handleCode}
            onMountError={() => setError("No se pudo abrir la cámara. Cierra el escáner y vuelve a intentarlo.")}
          />
          <InventoryScanTarget />
        </>
      ) : (
        <View style={styles.message}>
          {!permission || opening ? <ActivityIndicator /> : null}
          {error ? <Text accessibilityRole="alert" style={styles.messageText}>{error}</Text> : null}
          {permission && !permission.granted && !opening ? (
            <>
              <Text style={styles.messageText}>Permite el acceso a la cámara para escanear códigos.</Text>
              <OutlineButton
                title={permission.canAskAgain ? "Permitir cámara" : "Abrir ajustes"}
                onPress={() => void allowCamera()}
              />
            </>
          ) : null}
        </View>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar cámara" onPress={onClose} style={styles.close}>
        <Icon name="close" size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { height: scanPreviewHeight, width: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "#111" },
  close: {
    position: "absolute", top: 10, right: 10, width: 38, height: 38,
    alignItems: "center", justifyContent: "center", borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.48)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)",
  },
  message: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: space.lg, gap: space.sm },
  messageText: { ...type.bodyMd, color: stitch.onPrimary, textAlign: "center" },
});
