import { useCallback, useEffect, useRef } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { stitch, type } from "./theme";

const HOLD_MS = 3000;
// Mismo verde que las demás pantallas de éxito (solicitud enviada, informe enviado).
const SUCCESS = "#9fd6a1";

/** Overlay tipo “visto / enviado” con check animado (~3 s) y salida manual inmediata. */
export function SentSuccessOverlay({
  title,
  subtitle,
  onDone,
}: {
  title: string;
  subtitle?: string;
  onDone: () => void;
}) {
  const scale = useRef(new Animated.Value(0.4)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(0)).current;
  const content = useRef(new Animated.Value(0)).current;
  const checkScale = check.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onDoneRef.current();
  }, []);

  useEffect(() => {
    finishedRef.current = false;
    scale.setValue(0.4);
    opacity.setValue(0);
    check.setValue(0);
    content.setValue(0);
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]),
      Animated.timing(check, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(content, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    const timer = setTimeout(finish, HOLD_MS);
    return () => clearTimeout(timer);
  }, [scale, opacity, check, content, finish]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={finish} statusBarTranslucent>
      <View style={styles.screen} accessibilityRole="summary">
        <View style={styles.center}>
          <Animated.View style={[styles.badge, { opacity, transform: [{ scale }] }]}>
            <Animated.View style={{ opacity: check, transform: [{ scale: checkScale }] }}>
              <Icon name="check" size={56} color="#fff" />
            </Animated.View>
          </Animated.View>
          <Animated.View
            style={[
              styles.copy,
              {
                opacity: content,
                transform: [
                  {
                    translateY: content.interpolate({
                      inputRange: [0, 1],
                      outputRange: [12, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
          </Animated.View>
          <Animated.View style={{ opacity: content }}>
            <Pressable
              onPress={finish}
              style={({ pressed }) => [styles.button, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
              accessibilityLabel="Continuar"
            >
              <Text style={styles.buttonText}>Continuar</Text>
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: "100%",
    minHeight: "100%",
    backgroundColor: stitch.surface,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    ...(Platform.OS === "web"
      ? ({ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 10000 } as const)
      : null),
  },
  center: { alignItems: "center", gap: 20, maxWidth: 360 },
  badge: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: SUCCESS,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { alignItems: "center", gap: 8 },
  title: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  sub: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
  button: {
    marginTop: 8,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: stitch.primary,
  },
  buttonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
});
