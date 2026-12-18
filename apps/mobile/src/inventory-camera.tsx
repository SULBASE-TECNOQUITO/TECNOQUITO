import { createElement, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { createStableInventoryScan } from "./inventory-scan-gate";
import { inventoryBarcodeFormats, InventoryScanTarget, isScanInAim, scanPreviewHeight } from "./inventory-scan-target";
import { enableScanAudio, playScanBeep } from "./scan-beep";

export type InventoryCameraProps = {
  onCode: (code: string) => void | boolean;
  onClose: () => void;
  repeatAfterRemoval?: boolean;
};

export function InventoryCamera({ onCode, onClose, repeatAfterRemoval = false }: InventoryCameraProps) {
  const video = useRef<HTMLVideoElement | null>(null);
  const onResult = useRef(onCode);
  onResult.current = onCode;
  const [error, setError] = useState("");

  useEffect(() => {
    if (!video.current) return;
    enableScanAudio();
    const preview = video.current;
    let closed = false;
    const acceptCode = createStableInventoryScan(repeatAfterRemoval);
    let controls: { stop(): void } | undefined;

    async function scan() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("La cámara requiere abrir la aplicación por HTTPS o en localhost.");
        return;
      }
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"), import("@zxing/library"),
      ]);
      if (closed) return;
      const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, Object.values(inventoryBarcodeFormats).map((format) => BarcodeFormat[format])]]);
      controls = await new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 150,
        delayBetweenScanSuccess: 150,
      }).decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: "environment" } } },
        preview,
        (result) => {
          if (!result || closed) return;
          const { videoWidth, videoHeight, clientWidth, clientHeight } = preview;
          if (!videoWidth || !videoHeight || !clientWidth || !clientHeight) return;
          const scale = Math.max(clientWidth / videoWidth, clientHeight / videoHeight);
          const points = (result.getResultPoints() ?? []).filter(Boolean).map((point) => ({
            x: (point.getX() - videoWidth / 2) * scale + clientWidth / 2,
            y: (point.getY() - videoHeight / 2) * scale + clientHeight / 2,
          }));
          const code = result.getText();
          if (!isScanInAim(points, clientWidth, clientHeight) || !acceptCode(code, String(result.getBarcodeFormat()))) return;
          if (onResult.current(code) !== false) void playScanBeep();
        },
      );
      if (closed) controls.stop();
    }

    void scan().catch(() => {
      if (!closed) setError("No se pudo abrir la cámara. Revisa el permiso o usa el lector de teclado.");
    });
    return () => {
      closed = true;
      controls?.stop();
    };
  }, [repeatAfterRemoval]);

  return (
    <View style={styles.preview}>
      {createElement("video", {
        ref: video,
        muted: true,
        playsInline: true,
        style: { display: "block", width: "100%", height: scanPreviewHeight, background: "#111", borderRadius: 12, objectFit: "cover" },
      })}
      <InventoryScanTarget />
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar cámara" onPress={onClose} style={styles.close}>
        <Icon name="close" size={20} color="#fff" />
      </Pressable>
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { width: "100%", position: "relative" },
  close: {
    position: "absolute", top: 10, right: 10, width: 38, height: 38,
    alignItems: "center", justifyContent: "center", borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.48)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)",
  },
});
