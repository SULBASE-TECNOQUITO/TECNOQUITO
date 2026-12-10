import { useEffect, useRef, useState } from "react";
import { LayoutChangeEvent, Platform, StyleSheet, Text, View } from "react-native";
import { Icon } from "./chrome";
import { stitch, type } from "./theme";

type Props = {
  label?: string;
  disabled?: boolean;
  onConfirm: () => void;
};

const THUMB = 52;
const PAD = 4;

/**
 * Deslizable estilo “swipe to call”: pista gris pastilla + círculo a la izquierda.
 * Usa pointer/touch nativos para que funcione en PWA móvil y desktop.
 */
export function SlideToConfirm({ label = "Desliza para confirmar", disabled = false, onConfirm }: Props) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [offset, setOffset] = useState(0);
  const trackRef = useRef<View>(null);
  const dragging = useRef(false);
  const startPageX = useRef(0);
  const startOffset = useRef(0);
  const offsetRef = useRef(0);
  const confirmed = useRef(false);
  const maxRef = useRef(0);
  const onConfirmRef = useRef(onConfirm);
  const disabledRef = useRef(disabled);

  onConfirmRef.current = onConfirm;
  disabledRef.current = disabled;
  maxRef.current = Math.max(0, trackWidth - THUMB - PAD * 2);

  useEffect(() => {
    confirmed.current = false;
    offsetRef.current = 0;
    setOffset(0);
  }, [label]);

  function setThumb(next: number) {
    offsetRef.current = next;
    setOffset(next);
  }

  function finish() {
    if (!dragging.current) return;
    dragging.current = false;
    if (disabledRef.current || confirmed.current) return;
    const max = maxRef.current;
    if (max > 0 && offsetRef.current >= max * 0.85) {
      confirmed.current = true;
      setThumb(max);
      onConfirmRef.current();
      return;
    }
    setThumb(0);
  }

  function begin(pageX: number) {
    if (disabledRef.current || confirmed.current) return;
    dragging.current = true;
    startPageX.current = pageX;
    startOffset.current = offsetRef.current;
  }

  function move(pageX: number) {
    if (!dragging.current || disabledRef.current || confirmed.current) return;
    const max = maxRef.current;
    const next = Math.max(0, Math.min(max, startOffset.current + (pageX - startPageX.current)));
    setThumb(next);
  }

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;

    function onPointerMove(event: PointerEvent) {
      if (!dragging.current) return;
      event.preventDefault();
      move(event.clientX);
    }

    function onPointerUp() {
      finish();
    }

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  function onLayout(event: LayoutChangeEvent) {
    setTrackWidth(event.nativeEvent.layout.width);
  }

  const max = maxRef.current;
  const progress = max > 0 ? offset / max : 0;

  return (
    <View
      ref={trackRef}
      style={[styles.track, disabled && styles.trackDisabled]}
      onLayout={onLayout}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      onStartShouldSetResponder={() => !disabled && !confirmed.current}
      onMoveShouldSetResponder={() => !disabled && !confirmed.current}
      onResponderGrant={(event) => begin(event.nativeEvent.pageX)}
      onResponderMove={(event) => move(event.nativeEvent.pageX)}
      onResponderRelease={finish}
      onResponderTerminate={finish}
      // @ts-expect-error web pointer
      onPointerDown={(event: { nativeEvent: { clientX: number }; preventDefault?: () => void }) => {
        event.preventDefault?.();
        begin(event.nativeEvent.clientX);
      }}
    >
      <Text style={[styles.label, progress > 0.25 && styles.labelFaded]} pointerEvents="none">
        {label}
      </Text>
      <Text style={styles.chevrons} pointerEvents="none">
        ››
      </Text>
      <View
        pointerEvents="none"
        style={[
          styles.thumb,
          {
            transform: [{ translateX: offset + PAD }],
          },
        ]}
      >
        <Icon name="chevron-right" size={26} color="#fff" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 60,
    borderRadius: 999,
    backgroundColor: "#e5e5e5",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#d0d0d0",
    // @ts-expect-error web
    touchAction: "none",
    userSelect: "none",
  },
  trackDisabled: { opacity: 0.45 },
  label: {
    ...type.labelMd,
    fontSize: 15,
    fontWeight: "600",
    color: "#4a4a4a",
    textAlign: "center",
    paddingHorizontal: THUMB + 28,
  },
  labelFaded: { opacity: 0.25 },
  chevrons: {
    position: "absolute",
    right: 18,
    ...type.headlineMd,
    fontSize: 22,
    color: "#b0b0b0",
    fontWeight: "300",
  },
  thumb: {
    position: "absolute",
    left: 0,
    top: PAD,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: "#8a8a8a",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
    // @ts-expect-error web
    boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
  },
});
