import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { loadOrgHq, loadTickets, type OrgHq, type Ticket } from "../../src/api";
import { AppHeader, Badge, Card, Icon, statusLabel } from "../../src/chrome";
import { mapsNavigateUrl, openMapsUrl } from "../../src/geo";
import { techTicketsForDay } from "../../src/office-day";
import { RouteStopsMap, type HomeBaseMarker, type RouteStopMarker } from "../../src/route-stops-map";
import { readToken } from "../../src/session";
import { bogotaDateKey, formatBogotaFullDate, formatBogotaTime } from "../../src/time-bogota";
import { TICKET_TYPE_LABEL, URGENCY_LABEL, radius, space, stitch, type } from "../../src/theme";

function hasCoords(ticket: Ticket): ticket is Ticket & { latitude: number; longitude: number } {
  return (
    ticket.latitude != null &&
    ticket.longitude != null &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude)
  );
}

function urgencyKey(ticket: Ticket): "urgent" | "normal" {
  return ticket.urgency === "urgent" ? "urgent" : "normal";
}

async function openInGoogleMaps(ticket: Ticket) {
  if (hasCoords(ticket)) {
    await openMapsUrl(mapsNavigateUrl({ latitude: ticket.latitude, longitude: ticket.longitude }));
    return;
  }
  const query = ticket.address || ticket.location_label || ticket.company_name;
  if (!query) return;
  await openMapsUrl(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
}

function RouteStopCard({ ticket, stopNumber, onPress }: { ticket: Ticket; stopNumber: number; onPress: () => void }) {
  const urgent = urgencyKey(ticket) === "urgent";
  const place = [ticket.company_name, ticket.location_label || ticket.address].filter(Boolean).join(" · ");
  const canOpenMaps = hasCoords(ticket) || Boolean(ticket.address || ticket.location_label || ticket.company_name);
  const time = formatBogotaTime(ticket.scheduled_at);

  return (
    <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.92 }}>
      <Card style={styles.stopCard}>
        <View style={[styles.stopBanner, urgent ? styles.stopBannerUrgent : styles.stopBannerNormal]}>
          <Text style={styles.stopBannerText}>
            PARADA {stopNumber}
            {time ? ` · ${time}` : ""}: {URGENCY_LABEL[urgencyKey(ticket)]?.toUpperCase() ?? "NORMAL"}
          </Text>
        </View>
        <View style={styles.stopBody}>
          <View style={styles.stopTop}>
            <Text style={styles.stopTitle} numberOfLines={2}>
              {place || "Cliente"}
            </Text>
            <Badge text={TICKET_TYPE_LABEL[ticket.type] ?? ticket.type} tone="type" />
          </View>
          <View style={styles.metaRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir en Google Maps"
              hitSlop={8}
              disabled={!canOpenMaps}
              onPress={(event) => {
                event.stopPropagation?.();
                void openInGoogleMaps(ticket);
              }}
              style={({ pressed }) => [styles.mapIconBtn, pressed && { opacity: 0.7 }]}
            >
              <Icon name="map" size={18} color={stitch.tertiaryContainer} />
            </Pressable>
            <Text style={styles.meta} numberOfLines={1}>
              {ticket.address || "Ver en mapa"}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Icon name="print" size={16} color={stitch.secondary} />
            <Text style={styles.meta} numberOfLines={1}>
              {ticket.equipment_name || "Equipo"}
            </Text>
            <Text style={styles.ticketNumber}>{ticket.number}</Text>
            <Text style={styles.statusLabel}>{statusLabel(ticket)}</Text>
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

function SideButton({ direction, onPress }: { direction: "left" | "right"; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction === "left" ? "Parada anterior" : "Parada siguiente"}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.sideBtn, direction === "left" ? styles.sideBtnLeft : styles.sideBtnRight, pressed && { opacity: 0.85 }]}
    >
      <Icon name={direction === "left" ? "chevron-left" : "chevron-right"} size={26} color={stitch.onSurface} />
    </Pressable>
  );
}

export default function TechHome() {
  const dayKey = bogotaDateKey();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [hq, setHq] = useState<OrgHq | null>(null);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [followFocus, setFollowFocus] = useState(false);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      try {
        const [ticketRes, hqRes] = await Promise.all([loadTickets(token), loadOrgHq(token).catch(() => null)]);
        setTickets(techTicketsForDay(ticketRes.tickets, dayKey));
        setHq(hqRes);
        setActiveIndex(0);
        setFollowFocus(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error");
      }
    })();
  }, [dayKey]);

  const markers: RouteStopMarker[] = useMemo(
    () =>
      tickets.flatMap((ticket, index) =>
        hasCoords(ticket)
          ? [
              {
                id: ticket.id,
                stopNumber: index + 1,
                latitude: ticket.latitude,
                longitude: ticket.longitude,
                urgent: urgencyKey(ticket) === "urgent",
              },
            ]
          : [],
      ),
    [tickets],
  );

  const homeBase: HomeBaseMarker | null = useMemo(
    () =>
      hq && Number.isFinite(hq.latitude) && Number.isFinite(hq.longitude)
        ? { label: hq.label, latitude: hq.latitude, longitude: hq.longitude }
        : null,
    [hq],
  );

  const ticket = tickets[activeIndex] ?? null;
  const focusStopId = ticket?.id ?? null;

  function openTicket(id: string) {
    const stop = tickets.findIndex((item) => item.id === id) + 1;
    const of = tickets.length;
    router.push(`/tech/ticket/${id}?stop=${stop}&of=${of}`);
  }

  function selectStopIndex(index: number) {
    if (tickets.length === 0) return;
    const wrapped = ((index % tickets.length) + tickets.length) % tickets.length;
    setActiveIndex(wrapped);
    setFollowFocus(true);
  }

  function step(direction: -1 | 1) {
    selectStopIndex(activeIndex + direction);
  }

  return (
    <View style={styles.root}>
      <AppHeader />
      <View style={styles.body}>
        <View style={styles.mapStage}>
          <RouteStopsMap
            style={styles.map}
            stops={markers}
            homeBase={homeBase}
            followFocus={followFocus}
            focusStopId={focusStopId}
            onSelectStop={(id) => {
              const index = tickets.findIndex((item) => item.id === id);
              selectStopIndex(index);
            }}
          />
          <View style={styles.dateBadge} pointerEvents="none">
            <Text style={styles.dateBadgeEyebrow}>Ruta</Text>
            <Text style={styles.dateBadgeText} numberOfLines={1}>
              {formatBogotaFullDate(dayKey)}
            </Text>
          </View>
          {tickets.length > 1 ? (
            <>
              <SideButton direction="left" onPress={() => step(-1)} />
              <SideButton direction="right" onPress={() => step(1)} />
            </>
          ) : null}
        </View>

        <View style={styles.carousel}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {tickets.length === 0 && !error ? (
            <View style={styles.emptyWrap}>
              <Image
                source={require("../../assets/teki-empty.png")}
                style={styles.panda}
                resizeMode="contain"
                accessibilityLabel="Teki"
              />
              <Text style={styles.emptyTitle}>Sin ruta hoy</Text>
              <Text style={styles.emptySub}>No tienes asignaciones para {formatBogotaFullDate(dayKey)}</Text>
            </View>
          ) : null}
          {ticket ? (
            <RouteStopCard ticket={ticket} stopNumber={activeIndex + 1} onPress={() => openTicket(ticket.id)} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  body: { flex: 1 },
  mapStage: { flex: 1, minHeight: 0, position: "relative" },
  map: { flex: 1, minHeight: 0 },
  dateBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 64,
    zIndex: 8,
    maxWidth: 280,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    // @ts-expect-error web
    boxShadow: "0 1px 4px rgba(0,0,0,0.16)",
  },
  dateBadgeEyebrow: {
    ...type.labelSm,
    color: stitch.secondary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  dateBadgeText: {
    ...type.labelMd,
    color: stitch.onSurface,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  carousel: {
    backgroundColor: stitch.background,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    paddingHorizontal: space.md,
    borderTopWidth: 1,
    borderTopColor: stitch.surfaceContainerHigh,
  },
  sideBtn: {
    position: "absolute",
    top: "50%",
    marginTop: -22,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.94)",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    zIndex: 5,
    elevation: 4,
  },
  sideBtnLeft: { left: 10 },
  sideBtnRight: { right: 10 },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    minHeight: 168,
  },
  panda: { width: 160, height: 160, marginBottom: 4 },
  emptyTitle: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  emptySub: { ...type.bodyMd, color: stitch.secondary, textAlign: "center", textTransform: "capitalize" },
  error: { ...type.bodyMd, color: stitch.secondary, paddingHorizontal: space.md, marginBottom: 8 },
  stopCard: { padding: 0, overflow: "hidden", gap: 0, minHeight: 168 },
  stopBanner: {
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  stopBannerUrgent: { backgroundColor: stitch.error },
  stopBannerNormal: { backgroundColor: stitch.tertiaryContainer },
  stopBannerText: {
    ...type.labelSm,
    color: "#fff",
    letterSpacing: 0.6,
  },
  stopBody: { paddingHorizontal: 14, paddingVertical: 12, gap: 8, minHeight: 120, justifyContent: "flex-start" },
  stopTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    minHeight: 44,
  },
  stopTitle: { ...type.headlineMd, fontSize: 17, lineHeight: 22, color: stitch.onSurface, flex: 1, minHeight: 44 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  mapIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.surfaceContainer,
  },
  meta: { ...type.bodyMd, fontSize: 14, lineHeight: 20, color: stitch.secondary, flexShrink: 1, flex: 1 },
  ticketNumber: { ...type.labelSm, color: stitch.onSurfaceVariant },
  statusLabel: { ...type.labelSm, color: stitch.secondary },
});
