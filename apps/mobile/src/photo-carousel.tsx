import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Icon } from "./chrome";
import { radius, stitch, type } from "./theme";

function ThumbIn({
  url,
  index,
  onPress,
  headers,
}: {
  url: string;
  index: number;
  onPress: () => void;
  headers?: Record<string, string>;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 480,
      delay: 80 + index * 90,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, index, url]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [36, 0],
  });

  return (
    <Animated.View style={{ opacity: anim, transform: [{ translateY }] }}>
      <Pressable onPress={onPress} style={styles.thumbWrap}>
        <Image source={{ uri: url, headers }} style={styles.thumb} />
      </Pressable>
    </Animated.View>
  );
}

/** Miniaturas (entran desde abajo) + lightbox carrusel al tocar. */
export function PhotoEvidence({
  urls,
  title = "Evidencia fotográfica",
  headers,
}: {
  urls: string[];
  title?: string;
  headers?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const titleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!urls.length) return;
    titleAnim.setValue(0);
    Animated.timing(titleAnim, {
      toValue: 1,
      duration: 400,
      delay: 40,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [titleAnim, urls.join("|")]);

  useEffect(() => {
    if (!open) return;
    if (index >= urls.length) setIndex(Math.max(0, urls.length - 1));
  }, [open, index, urls.length]);

  if (!urls.length) return null;

  function openAt(i: number) {
    setIndex(i);
    setOpen(true);
  }

  function prev() {
    setIndex((i) => (i <= 0 ? urls.length - 1 : i - 1));
  }

  function next() {
    setIndex((i) => (i >= urls.length - 1 ? 0 : i + 1));
  }

  const titleY = titleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 0],
  });

  return (
    <View style={styles.block}>
      <Animated.View style={{ opacity: titleAnim, transform: [{ translateY: titleY }] }}>
        <Text style={styles.title}>{title}</Text>
      </Animated.View>
      <View style={styles.grid}>
        {urls.map((url, i) => (
          <ThumbIn key={url} url={url} index={i} onPress={() => openAt(i)} headers={headers} />
        ))}
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable style={styles.close} onPress={() => setOpen(false)} accessibilityLabel="Cerrar">
            <Icon name="close" size={28} color="#fff" />
          </Pressable>

          <View style={styles.stage}>
            {urls.length > 1 ? (
              <Pressable onPress={prev} style={styles.nav} accessibilityLabel="Anterior">
                <Icon name="chevron-left" size={36} color="#fff" />
              </Pressable>
            ) : (
              <View style={styles.navSpacer} />
            )}

            <Image source={{ uri: urls[index], headers }} style={styles.full} resizeMode="contain" />

            {urls.length > 1 ? (
              <Pressable onPress={next} style={styles.nav} accessibilityLabel="Siguiente">
                <Icon name="chevron-right" size={36} color="#fff" />
              </Pressable>
            ) : (
              <View style={styles.navSpacer} />
            )}
          </View>

          <Text style={styles.counter}>
            {index + 1} / {urls.length}
          </Text>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 12, gap: 8, overflow: "hidden" },
  title: { ...type.labelMd, fontWeight: "700", color: stitch.onSurface },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumbWrap: { borderRadius: radius.md, overflow: "hidden" },
  thumb: {
    width: 96,
    height: 96,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    justifyContent: "center",
    paddingVertical: 24,
  },
  close: {
    position: "absolute",
    top: 16,
    right: 16,
    zIndex: 2,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 8,
  },
  nav: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  navSpacer: { width: 48 },
  full: {
    flex: 1,
    height: 420,
    maxWidth: 720,
  },
  counter: {
    ...type.labelMd,
    color: "#fff",
    textAlign: "center",
    marginTop: 12,
  },
});
