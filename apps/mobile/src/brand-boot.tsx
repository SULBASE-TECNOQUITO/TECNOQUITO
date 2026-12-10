import { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import { stitch } from "./theme";

let bootGrewOnce = false;

/** Marca que el emblema ya se animó en este arranque (evita repetirlo al redirigir). */
export function markBrandBootShown() {
  bootGrewOnce = true;
}

export function hasBrandBootShown() {
  return bootGrewOnce;
}

/** Permite que el boot del cliente anime de nuevo tras el RoleGate. */
export function resetBrandBootGrowth() {
  bootGrewOnce = false;
}

/** Solo el emblema: crece una vez al aparecer (sin pulso). */
export function BrandBoot() {
  const scale = useRef(new Animated.Value(bootGrewOnce ? 1 : 0.72)).current;

  useEffect(() => {
    if (bootGrewOnce) return;
    bootGrewOnce = true;
    Animated.timing(scale, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [scale]);

  return (
    <View style={styles.root} accessibilityLabel="Cargando TecnoQuito">
      <View style={styles.bgOrb} pointerEvents="none" />
      <Animated.View style={[styles.markWrap, { transform: [{ scale }] }]}>
        <View style={styles.halo} />
        <Image
          source={require("../assets/favicon-emblem.png")}
          style={styles.emblem}
          resizeMode="contain"
          accessibilityLabel="TecnoQuito"
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.background,
    paddingHorizontal: 28,
  },
  bgOrb: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(230, 0, 18, 0.06)",
  },
  markWrap: {
    width: 120,
    height: 120,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: "rgba(230, 0, 18, 0.14)",
  },
  emblem: { width: 96, height: 96 },
});
