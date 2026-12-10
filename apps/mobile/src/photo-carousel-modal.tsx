import { useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { radius, stitch, type } from "./theme";

export type CarouselSlide = {
  uri: string;
  label: string;
};

type Props = {
  visible: boolean;
  slides: CarouselSlide[];
  initialIndex?: number;
  onClose: () => void;
};

/**
 * Carrusel a pantalla: equipo + fotos del pedido del cliente.
 */
export function PhotoCarouselModal({ visible, slides, initialIndex = 0, onClose }: Props) {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    if (visible) {
      setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, slides.length - 1))));
    }
  }, [visible, initialIndex, slides.length]);

  if (!visible || slides.length === 0) return null;

  const slide = slides[index]!;
  const canPrev = index > 0;
  const canNext = index < slides.length - 1;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismiss} onPress={onClose} accessibilityLabel="Cerrar" />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.label}>{slide.label}</Text>
              <Text style={styles.counter}>
                {index + 1} / {slides.length}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.75 }]}
            >
              <Icon name="close" size={22} color="#fff" />
            </Pressable>
          </View>

          <View style={styles.stage}>
            <Image source={{ uri: slide.uri }} style={styles.image} resizeMode="contain" />

            {canPrev ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Anterior"
                onPress={() => setIndex((i) => Math.max(0, i - 1))}
                style={({ pressed }) => [styles.navBtn, styles.navLeft, pressed && { opacity: 0.8 }]}
              >
                <Icon name="chevron-left" size={28} color="#fff" />
              </Pressable>
            ) : null}

            {canNext ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Siguiente"
                onPress={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
                style={({ pressed }) => [styles.navBtn, styles.navRight, pressed && { opacity: 0.8 }]}
              >
                <Icon name="chevron-right" size={28} color="#fff" />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.dots}>
            {slides.map((item, i) => (
              <Pressable
                key={`${item.uri}-${i}`}
                onPress={() => setIndex(i)}
                style={[styles.dot, i === index && styles.dotOn]}
                accessibilityLabel={`Foto ${i + 1}`}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10,12,14,0.88)",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 28,
  },
  dismiss: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    zIndex: 2,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: "#121414",
    maxHeight: "92%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  label: { ...type.labelMd, color: "#fff", fontWeight: "700" },
  counter: { ...type.labelSm, color: "rgba(255,255,255,0.65)", letterSpacing: 0 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  stage: {
    minHeight: 280,
    height: 360,
    maxHeight: 420,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#0b0c0c",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  navBtn: {
    position: "absolute",
    top: "50%",
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  navLeft: { left: 10 },
  navRight: { right: 10 },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  dotOn: {
    backgroundColor: "#fff",
    width: 18,
  },
});
