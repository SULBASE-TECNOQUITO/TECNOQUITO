import { useEffect, useRef, useState } from "react";
import { Animated, Easing, LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import type { Ticket } from "./api";
import { ticketStatus } from "./chrome";
import { radius, stitch, type } from "./theme";

const VISIT_STEPS = [
  { id: "requested", label: "Solicitado" },
  { id: "scheduled", label: "Programado" },
  { id: "en_route", label: "En camino" },
  { id: "on_site", label: "En sitio" },
  { id: "completed", label: "Finalizado" },
] as const;

const SUPPLY_STEPS = [
  { id: "requested", label: "Solicitado" },
  { id: "preparing", label: "Preparando" },
  { id: "dispatched", label: "Despachado" },
  { id: "delivered", label: "Entregado" },
] as const;

function stepIndex(steps: readonly { id: string }[], status: string): number {
  if (status === "cancelled") return -1;
  return steps.findIndex((step) => step.id === status);
}

export function ClientRequestProgress({ ticket }: { ticket: Ticket }) {
  const status = ticketStatus(ticket);
  const steps = ticket.type === "supplies" ? SUPPLY_STEPS : VISIT_STEPS;
  const current = stepIndex(steps, status);
  const cancelled = status === "cancelled";
  const target =
    cancelled || current < 0 ? 0 : steps.length <= 1 ? 1 : current / (steps.length - 1);

  const [trackW, setTrackW] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (cancelled || current < 0) {
      progress.setValue(0);
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: target,
      duration: 1600,
      delay: 160,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [cancelled, current, target, progress, ticket.id, status]);

  const fillWidth =
    trackW <= 0
      ? 0
      : progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, trackW],
        });

  function onTrackLayout(e: LayoutChangeEvent) {
    setTrackW(e.nativeEvent.layout.width);
  }

  return (
    <View style={styles.wrap}>
      {cancelled ? <Text style={styles.cancelled}>Solicitud cancelada</Text> : null}
      <View style={styles.barSlot} onLayout={onTrackLayout}>
        <View style={styles.barTrack} />
        {!cancelled && trackW > 0 ? (
          <Animated.View style={[styles.barFill, { width: fillWidth }]} />
        ) : null}
      </View>
      <View style={styles.row}>
        {steps.map((step, index) => {
          const done = !cancelled && current >= 0 && index <= current;
          const active = !cancelled && index === current;
          return (
            <View key={step.id} style={styles.step}>
              <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]} />
              <Text style={[styles.label, done && styles.labelDone]} numberOfLines={2}>
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  cancelled: { ...type.labelMd, color: stitch.error },
  barSlot: {
    height: 4,
    marginHorizontal: 10,
    justifyContent: "center",
  },
  barTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 3,
    borderRadius: radius.full,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  barFill: {
    height: 3,
    borderRadius: radius.full,
    backgroundColor: stitch.primary,
  },
  row: { flexDirection: "row", alignItems: "flex-start" },
  step: { flex: 1, alignItems: "center", minWidth: 0 },
  dot: {
    width: 12,
    height: 12,
    borderRadius: radius.full,
    backgroundColor: stitch.surfaceContainerHigh,
    borderWidth: 2,
    borderColor: stitch.surfaceContainerHigh,
    zIndex: 1,
  },
  dotDone: { backgroundColor: stitch.primary, borderColor: stitch.primary },
  dotActive: {
    backgroundColor: stitch.primaryContainer,
    borderColor: stitch.primary,
    transform: [{ scale: 1.15 }],
  },
  label: {
    ...type.labelSm,
    color: stitch.secondary,
    textAlign: "center",
    marginTop: 8,
    letterSpacing: 0,
    fontSize: 11,
  },
  labelDone: { color: stitch.onSurface, fontWeight: "700" },
});
