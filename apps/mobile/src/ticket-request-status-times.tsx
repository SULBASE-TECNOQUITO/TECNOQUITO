import { useEffect, useRef, useState } from "react";
import { Animated, Easing, type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import type { Ticket, TicketEvent } from "./api";
import { formatBogotaDateTime } from "./time-bogota";
import { SUPPLY_STATUS_LABEL, VISIT_STATUS_LABEL, space, stitch, type } from "./theme";

const VISIT_TIME_STEPS = ["requested", "scheduled", "en_route", "on_site", "completed"] as const;
const SUPPLY_TIME_STEPS = ["requested", "preparing", "dispatched", "delivered"] as const;

function firstEventAt(events: TicketEvent[], status: string): string | null {
  const hit = events.find((ev) => ev.status === status);
  return hit?.at ?? null;
}

function StatusTimeRow({
  label,
  at,
  active,
  cancelled,
  index,
  rail,
}: {
  label: string;
  at: string | null;
  active: boolean;
  cancelled?: boolean;
  index: number;
  rail?: boolean;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 420,
      delay: 80 + index * 110,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, index, label, at]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });

  return (
    <Animated.View
      style={[
        rail ? styles.railTimeRow : styles.timeRow,
        { opacity: anim, transform: [{ translateY }] },
      ]}
    >
      <View
        style={[
          rail ? styles.railDot : styles.timeDot,
          at || active ? (rail ? styles.railDotOn : styles.timeDotOn) : null,
          cancelled ? (rail ? styles.railDotCancel : styles.timeDotCancel) : null,
          active && !cancelled ? (rail ? styles.railDotActive : styles.timeDotActive) : null,
        ]}
      />
      <View style={styles.timeCopy}>
        <Text
          style={[
            rail ? styles.railLabel : styles.timeLabel,
            at || active ? (rail ? styles.railLabelOn : styles.timeLabelOn) : null,
            cancelled ? (rail ? styles.railLabelCancel : styles.timeLabelCancel) : null,
          ]}
        >
          {label}
        </Text>
        <Text style={rail ? styles.railValue : styles.timeValue}>
          {at ? formatBogotaDateTime(at) : "Pendiente"}
        </Text>
      </View>
    </Animated.View>
  );
}

type StatusRow = {
  key: string;
  label: string;
  at: string | null;
  active: boolean;
  cancelled?: boolean;
};

function buildRows(ticket: Ticket, events: TicketEvent[]): { rows: StatusRow[]; current: string } {
  const supply = ticket.type === "supplies";
  const current = supply ? ticket.supply_status || "requested" : ticket.visit_status || "requested";
  const labels = supply ? SUPPLY_STATUS_LABEL : VISIT_STATUS_LABEL;
  const steps = supply ? SUPPLY_TIME_STEPS : VISIT_TIME_STEPS;

  const rows: StatusRow[] = steps.map((step) => {
    let at: string | null = firstEventAt(events, step);
    if (step === "requested") at = at || ticket.created_at || null;
    else if (step === "scheduled") at = at || ticket.scheduled_at || null;
    return {
      key: step,
      label: labels[step] ?? step,
      at,
      active: current === step,
    };
  });

  if (current === "cancelled") {
    rows.push({
      key: "cancelled",
      label: labels.cancelled ?? "Cancelado",
      at: firstEventAt(events, "cancelled"),
      active: true,
      cancelled: true,
    });
  }

  return { rows, current };
}

function RailTimeline({ rows, current, ticketId }: { rows: StatusRow[]; current: string; ticketId: string }) {
  const cancelled = current === "cancelled";
  const stepRows = cancelled ? rows.filter((r) => r.key !== "cancelled") : rows;
  const cancelledRow = cancelled ? rows.find((r) => r.key === "cancelled") : null;

  const doneCount = stepRows.filter((row) => Boolean(row.at)).length;
  const progressTarget =
    cancelled || stepRows.length <= 1
      ? 0
      : Math.max(0, (Math.max(doneCount, 1) - 1) / (stepRows.length - 1));

  const [trackH, setTrackH] = useState(0);
  const fill = useRef(new Animated.Value(0)).current;
  const signature = `${ticketId}|${rows.map((r) => `${r.key}:${r.at ?? ""}`).join("|")}|${current}`;

  useEffect(() => {
    fill.setValue(0);
    Animated.timing(fill, {
      toValue: progressTarget,
      duration: 1400,
      delay: 180,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [fill, progressTarget, signature]);

  function onTrackLayout(e: LayoutChangeEvent) {
    setTrackH(e.nativeEvent.layout.height);
  }

  const fillHeight =
    trackH <= 0
      ? 0
      : fill.interpolate({
          inputRange: [0, 1],
          outputRange: [0, trackH],
        });

  return (
    <View style={styles.timesBlock}>
      <View style={styles.timesRail} onLayout={onTrackLayout}>
        <View style={styles.timesTrack} />
        {trackH > 0 && !cancelled ? (
          <Animated.View style={[styles.timesFill, { height: fillHeight }]} />
        ) : null}
      </View>
      <View style={styles.timesRows}>
        {stepRows.map((row, index) => (
          <StatusTimeRow
            key={row.key}
            label={row.label}
            at={row.at}
            active={row.active}
            cancelled={row.cancelled}
            index={index}
            rail
          />
        ))}
        {cancelledRow ? (
          <StatusTimeRow
            label={cancelledRow.label}
            at={cancelledRow.at}
            active={cancelledRow.active}
            cancelled
            index={stepRows.length}
            rail
          />
        ) : null}
      </View>
    </View>
  );
}

export function TicketRequestStatusTimes({
  ticket,
  events,
  animatedRail = false,
}: {
  ticket: Ticket;
  events: TicketEvent[];
  /** Timeline con barra vertical animada (vista cliente). */
  animatedRail?: boolean;
}) {
  const { rows, current } = buildRows(ticket, events);

  return (
    <View style={styles.timeWrap}>
      <Text style={styles.blockTitle}>Tiempos de la solicitud</Text>
      {animatedRail ? (
        <RailTimeline rows={rows} current={current} ticketId={ticket.id} />
      ) : (
        <View style={styles.timeList}>
          {rows.map((row, idx) => (
            <StatusTimeRow
              key={row.key}
              label={row.label}
              at={row.at}
              active={row.active}
              cancelled={row.cancelled}
              index={idx}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  timeWrap: { gap: space.sm },
  timeList: { gap: space.sm },
  timeRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  timeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: stitch.outlineVariant,
  },
  timeDotOn: { backgroundColor: stitch.secondary },
  timeDotActive: { backgroundColor: stitch.tertiaryContainer, transform: [{ scale: 1.2 }] },
  timeDotCancel: { backgroundColor: stitch.primary },
  timeCopy: { flex: 1 },
  timeLabel: { ...type.labelMd, color: stitch.secondary },
  timeLabelOn: { color: stitch.onSurface, fontWeight: "600" },
  timeLabelCancel: { color: stitch.primary, fontWeight: "700" },
  timeValue: { ...type.bodySm, color: stitch.secondary },
  blockTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  timesBlock: { position: "relative", paddingLeft: 2 },
  timesRail: {
    position: "absolute",
    left: 7,
    top: 10,
    bottom: 10,
    width: 3,
  },
  timesTrack: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 2,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  timesFill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    borderRadius: 2,
    backgroundColor: stitch.primary,
  },
  timesRows: { gap: 14 },
  railTimeRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  railDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
    backgroundColor: stitch.surfaceContainerHigh,
    borderWidth: 2,
    borderColor: stitch.surfaceContainerHigh,
    zIndex: 1,
  },
  railDotOn: { backgroundColor: stitch.primary, borderColor: stitch.primary },
  railDotActive: {
    backgroundColor: stitch.primaryContainer,
    borderColor: stitch.primary,
    transform: [{ scale: 1.15 }],
  },
  railDotCancel: { backgroundColor: stitch.error, borderColor: stitch.error },
  railLabel: { ...type.labelMd, color: stitch.secondary, fontWeight: "600" },
  railLabelOn: { color: stitch.onSurface },
  railLabelCancel: { color: stitch.error },
  railValue: { ...type.bodyMd, color: stitch.secondary },
});