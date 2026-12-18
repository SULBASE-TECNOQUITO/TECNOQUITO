import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";
import { Card } from "./chrome";
import { stitch, type } from "./theme";

/** Teki vacío con un suspiro suave, para listas vacías. Respeta "reducir movimiento". */
export function EmptyPanda({ title, bare, sad }: { title: string; bare?: boolean; sad?: boolean }) {
  const [offset] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const timing = { easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false };
    const sigh = Animated.sequence([
      Animated.timing(offset, { ...timing, toValue: 4, duration: 850 }),
      Animated.timing(offset, { ...timing, toValue: 0, duration: 1050 }),
    ]);
    let active = true;
    const reducedMotion = Platform.OS === "web"
      ? Promise.resolve(typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      : AccessibilityInfo.isReduceMotionEnabled();
    void reducedMotion.then((reduce) => {
      if (active && !reduce) sigh.start();
    }).catch(() => undefined);
    return () => {
      active = false;
      sigh.stop();
    };
  }, [offset]);

  const body = (
    <>
      <Animated.Image
        source={sad ? require("../assets/teki-sad.png") : require("../assets/teki-empty.png")}
        style={[styles.panda, { transform: [{ translateY: offset }] }]}
        resizeMode="contain"
        accessibilityLabel={sad ? "Teki triste" : "Teki"}
      />
      <Text style={[styles.title, bare && styles.titleBare]}>{title}</Text>
    </>
  );

  if (bare) {
    return <View style={styles.empty}>{body}</View>;
  }

  return <Card style={styles.empty}>{body}</Card>;
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", gap: 8, paddingVertical: 18 },
  panda: { width: 128, height: 128 },
  title: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  titleBare: { ...type.bodyMd, color: stitch.error, fontWeight: "600" },
});
