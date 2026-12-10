import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { stitch, type } from "./theme";

const HOLD_MS = 3000;

/** Overlay tipo “visto / enviado” con check animado (~3 s). */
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

  useEffect(() => {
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
    const timer = setTimeout(onDone, HOLD_MS);
    return () => clearTimeout(timer);
  }, [scale, opacity, check, content, onDone]);

  return (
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: stitch.surface,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  center: { alignItems: "center", gap: 20, maxWidth: 360 },
  badge: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: stitch.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { alignItems: "center", gap: 8 },
  title: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  sub: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
});
