import { useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encodeSignaturePng, signatureStrokeWidth, type SignaturePoint } from "./signature-png";
import { stitch, type } from "./theme";

type Props = {
  height?: number;
  onChange: (png: Uint8Array<ArrayBuffer> | null) => void;
};

export function SignaturePad({ height = 160, onChange }: Props) {
  const [width, setWidth] = useState(0);
  const [path, setPath] = useState("");
  const completed = useRef<SignaturePoint[][]>([]);
  const completedPath = useRef("");
  const current = useRef<SignaturePoint[]>([]);
  const origin = useRef<SignaturePoint | null>(null);
  const activePath = useRef("");

  function begin({ nativeEvent }: GestureResponderEvent) {
    const { locationX, locationY, pageX, pageY } = nativeEvent;
    origin.current = { x: pageX - locationX, y: pageY - locationY };
    current.current = [{ x: locationX, y: locationY }];
    activePath.current = `M ${locationX} ${locationY}`;
  }

  function move({ nativeEvent }: GestureResponderEvent) {
    if (!origin.current) return;
    const point = {
      x: Math.max(0, Math.min(width, nativeEvent.pageX - origin.current.x)),
      y: Math.max(0, Math.min(height, nativeEvent.pageY - origin.current.y)),
    };
    const last = current.current.at(-1)!;
    if (Math.hypot(point.x - last.x, point.y - last.y) < 0.5) return;
    current.current.push(point);
    activePath.current += ` L ${point.x} ${point.y}`;
    setPath(completedPath.current + activePath.current);
  }

  function finish() {
    origin.current = null;
    if (current.current.length > 1 && width > 0) {
      completed.current.push(current.current);
      completedPath.current += activePath.current + " ";
      onChange(encodeSignaturePng(completed.current, width, height));
    }
    current.current = [];
  }

  function clear() {
    origin.current = null;
    current.current = [];
    completed.current = [];
    completedPath.current = "";
    setPath("");
    onChange(null);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.box}>
        <View
          style={[{ height }, webGestureStyle]}
          accessibilityLabel="Área para dibujar la firma"
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          onStartShouldSetResponder={() => width > 0}
          onResponderGrant={begin}
          onResponderMove={move}
          onResponderRelease={finish}
          onResponderTerminate={finish}
          onResponderTerminationRequest={() => false}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              <Path d={path} fill="none" stroke="#111" strokeWidth={signatureStrokeWidth} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={clear} style={styles.clearBtn}>
        <Text style={styles.clearText}>Borrar firma</Text>
      </Pressable>
    </View>
  );
}

const webGestureStyle: (ViewStyle & { touchAction: "none"; userSelect: "none" }) | undefined =
  Platform.OS === "web" ? { touchAction: "none", userSelect: "none" } : undefined;
const styles = StyleSheet.create({
  wrap: { gap: 8 },
  box: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: 12,
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  clearBtn: { alignSelf: "flex-end", paddingVertical: 4 },
  clearText: { ...type.labelMd, color: stitch.tertiaryContainer },
});
