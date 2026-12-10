import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import type { TicketEvent } from "./api";
import { VISIT_STATUS_LABEL, radius, stitch, type } from "./theme";

const ROUTE_STATUSES = ["requested", "scheduled", "en_route", "on_site", "completed"] as const;

const ROUTE_LABEL: Record<string, string> = {
  requested: "Solicitado",
  scheduled: "Programado",
  en_route: "En camino",
  on_site: "En sitio",
  completed: "Finalizado",
};

function formatStamp(raw: string) {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("es-EC", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Barra horizontal tipo Amazon: se llena despacio hasta el último estado.
 * Etiquetas alineadas debajo de cada punto.
 */
export function VisitTimeline({
  events,
  createdAt,
}: {
  events: TicketEvent[];
  createdAt?: string | null;
}) {
  const byStatus = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of events) {
      if (!ROUTE_STATUSES.includes(ev.status as (typeof ROUTE_STATUSES)[number])) continue;
      if (!map.has(ev.status)) map.set(ev.status, ev.at);
    }
    if (!map.has("requested") && createdAt) {
      map.set("requested", createdAt);
    }
    return map;
  }, [events, createdAt]);

  const rows = useMemo(
    () =>
      ROUTE_STATUSES.map((status) => ({
        status,
        at: byStatus.get(status) || null,
        label: ROUTE_LABEL[status] || VISIT_STATUS_LABEL[status] || status,
        done: byStatus.has(status),
      })),
    [byStatus],
  );

  const lastDoneIndex = rows.reduce((acc, row, idx) => (row.done ? idx : acc), -1);
  const hasAny = lastDoneIndex >= 0;
  const target = lastDoneIndex <= 0 ? 0 : lastDoneIndex / (ROUTE_STATUSES.length - 1);

  const [trackW, setTrackW] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const signature = rows.map((r) => `${r.status}:${r.at ?? ""}`).join("|");

  useEffect(() => {
    if (!hasAny) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: target,
      duration: 1800,
      delay: 200,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [signature, hasAny, target, progress]);

  if (!hasAny) return null;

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
    <View style={styles.block}>
      <Text style={styles.title}>Tiempos de la visita</Text>

      <View style={styles.amazon}>
        {/* Pista entre el 1.er y el 3.er punto; etiquetas debajo de cada nodo */}
        <View style={styles.barSlot} onLayout={onTrackLayout}>
          <View style={styles.barTrack} />
          {trackW > 0 ? <Animated.View style={[styles.barFill, { width: fillWidth }]} /> : null}
        </View>

        <View style={styles.stepsRow}>
          {rows.map((row) => (
            <View key={row.status} style={styles.stepCol}>
              <View style={[styles.node, row.done ? styles.nodeDone : styles.nodePending]}>
                {row.done ? <View style={styles.nodeInner} /> : null}
              </View>
              <Text style={[styles.label, row.done && styles.labelDone]} numberOfLines={1}>
                {row.label}
              </Text>
              <Text style={styles.time} numberOfLines={2}>
                {row.at ? formatStamp(row.at) : "—"}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    marginTop: 4,
    marginBottom: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  title: { ...type.labelMd, fontWeight: "700", color: stitch.onSurface, marginBottom: 14 },
  amazon: {
    position: "relative",
    paddingTop: 2,
  },
  barSlot: {
    position: "absolute",
    left: "16.666%",
    right: "16.666%",
    top: 8,
    height: 4,
    justifyContent: "center",
  },
  barTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#d5d5d5",
  },
  barFill: {
    position: "absolute",
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#067d62",
  },
  stepsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  stepCol: {
    flex: 1,
    alignItems: "center",
    zIndex: 1,
  },
  node: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 3,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  nodeDone: {
    borderColor: "#067d62",
  },
  nodePending: {
    borderColor: "#d5d5d5",
  },
  nodeInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#067d62",
  },
  label: {
    ...type.labelSm,
    fontSize: 11,
    fontWeight: "700",
    color: stitch.secondary,
    textAlign: "center",
  },
  labelDone: {
    color: "#067d62",
  },
  time: {
    ...type.labelSm,
    fontSize: 10,
    lineHeight: 13,
    color: stitch.secondary,
    textAlign: "center",
    marginTop: 2,
  },
});
