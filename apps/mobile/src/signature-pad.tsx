import { useEffect, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { stitch, type } from "./theme";

type Props = {
  height?: number;
  onChange: (dataUrl: string | null) => void;
};

/** Firma a pulso (canvas web). En nativo se muestra aviso hasta integrar canvas nativo. */
export function SignaturePad({ height = 160, onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#111";

    function pos(event: PointerEvent) {
      const box = canvas!.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    }

    function down(event: PointerEvent) {
      drawing.current = true;
      const p = pos(event);
      ctx!.beginPath();
      ctx!.moveTo(p.x, p.y);
      canvas!.setPointerCapture(event.pointerId);
    }
    function move(event: PointerEvent) {
      if (!drawing.current) return;
      const p = pos(event);
      ctx!.lineTo(p.x, p.y);
      ctx!.stroke();
      hasInk.current = true;
      onChangeRef.current(canvas!.toDataURL("image/png"));
    }
    function up() {
      drawing.current = false;
    }

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
    };
  }, [height]);

  function clear() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInk.current = false;
    onChange(null);
  }

  if (Platform.OS !== "web") {
    return (
      <View style={[styles.box, { height }]}>
        <Text style={styles.hint}>Firma disponible en la app web / PWA</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={[styles.box, { height }]}>
        {/* @ts-expect-error canvas web */}
        <canvas ref={canvasRef} style={{ width: "100%", height, touchAction: "none", display: "block" }} />
      </View>
      <Pressable onPress={clear} style={styles.clearBtn}>
        <Text style={styles.clearText}>Borrar firma</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  box: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: 12,
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  hint: { ...type.bodyMd, color: stitch.secondary, textAlign: "center", marginTop: 48 },
  clearBtn: { alignSelf: "flex-end", paddingVertical: 4 },
  clearText: { ...type.labelMd, color: stitch.tertiaryContainer },
});
