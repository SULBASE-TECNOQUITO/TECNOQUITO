import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadTickets, mediaObjectUrl, type Ticket } from "../../src/api";
import { AppHeader, Badge, Card, Icon, Screen, statusLabel } from "../../src/chrome";
import { mapsNavigateUrl, openMapsUrl, openPhoneCall } from "../../src/geo";
import { techTicketsListForDay } from "../../src/office-day";
import { PhotoCarouselModal, type CarouselSlide } from "../../src/photo-carousel-modal";
import { readToken } from "../../src/session";
import { APP_UTC_OFFSET_LABEL, bogotaDateKey, formatBogotaFullDate, formatBogotaTime } from "../../src/time-bogota";
import { TICKET_TYPE_LABEL, URGENCY_LABEL, radius, space, stitch, type } from "../../src/theme";

function parseImageKeys(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
      .map((item) => item.trim());
  } catch {
    return [];
  }
}

function ticketCarouselSlides(ticket: Ticket): CarouselSlide[] {
  const equipment = parseImageKeys(ticket.equipment_image_keys_json).map((key, i) => ({
    uri: mediaObjectUrl(key),
    label: i === 0 ? "Equipo" : `Equipo ${i + 1}`,
  }));
  const request = parseImageKeys(ticket.request_photos_json).map((key, i) => ({
    uri: mediaObjectUrl(key),
    label: i === 0 ? "Foto del pedido" : `Pedido ${i + 1}`,
  }));
  return [...equipment, ...request];
}

function hasCoords(ticket: Ticket): ticket is Ticket & { latitude: number; longitude: number } {
  return (
    ticket.latitude != null &&
    ticket.longitude != null &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude)
  );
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

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: "location-on" | "print" | "badge" | "info-outline" | "notes";
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <Icon name={icon} size={16} color={stitch.secondary} />
      <View style={styles.detailTextCol}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

function StopDetailCard({
  ticket,
  stopNumber,
  total,
  onPress,
}: {
  ticket: Ticket;
  stopNumber: number;
  total: number;
  onPress: () => void;
}) {
  const completed = ticket.visit_status === "completed";
  const urgent = !completed && ticket.urgency === "urgent";
  const time = formatBogotaTime(ticket.scheduled_at);
  const canMaps =
    !completed && (hasCoords(ticket) || Boolean(ticket.address || ticket.location_label || ticket.company_name));
  const phone = completed ? null : ticket.location_phone?.trim() || null;
  const equipmentKeys = useMemo(() => parseImageKeys(ticket.equipment_image_keys_json), [ticket.equipment_image_keys_json]);
  const requestKeys = useMemo(() => parseImageKeys(ticket.request_photos_json), [ticket.request_photos_json]);
  const slides = useMemo(() => ticketCarouselSlides(ticket), [ticket]);
  /** Miniatura: solo foto de catálogo del equipo; si no hay, placeholder clickeable. */
  const coverUri = equipmentKeys[0] ? mediaObjectUrl(equipmentKeys[0]) : null;
  const canOpenCarousel = !completed && slides.length > 0;
  const [carouselOpen, setCarouselOpen] = useState(false);
  const requestCount = requestKeys.length;

  const cardInner = (
    <Card style={[styles.card, completed && styles.cardDone]}>
      <View
        style={[
          styles.banner,
          completed ? styles.bannerDone : urgent ? styles.bannerUrgent : styles.bannerNormal,
        ]}
      >
        <Text style={styles.bannerText}>
          {completed ? "COMPLETADO" : `PARADA ${stopNumber} DE ${total}`}
          {time ? ` · ${time}` : ""}
          {urgent ? " · URGENTE" : ""}
        </Text>
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <View style={styles.titleCol}>
            <Text style={[styles.title, completed && styles.titleDone]} numberOfLines={2}>
              {ticket.company_name || "Cliente"}
            </Text>
            {!completed && ticket.location_label ? (
              <Text style={styles.subtitle}>{ticket.location_label}</Text>
            ) : null}
          </View>
          <View style={styles.badgesCol}>
            {completed ? <Badge text="Completado" tone="ok" /> : null}
            <Badge text={TICKET_TYPE_LABEL[ticket.type] ?? ticket.type} tone="type" />
          </View>
        </View>

        {completed ? (
          <View style={styles.footer}>
            <Text style={[styles.ticketNo, styles.metaDone]}>{ticket.number}</Text>
            <Text style={[styles.status, styles.metaDone]}>{statusLabel(ticket)}</Text>
          </View>
        ) : (
          <>
            <View style={styles.mainRow}>
              <View style={styles.detailsCol}>
                {ticket.address ? <DetailRow icon="location-on" label="Dirección" value={ticket.address} /> : null}
                {ticket.equipment_name || ticket.equipment_serial ? (
                  <DetailRow
                    icon="print"
                    label="Equipo"
                    value={[ticket.equipment_name, ticket.equipment_serial].filter(Boolean).join(" · ")}
                  />
                ) : null}
                {ticket.location_access_contact ? (
                  <DetailRow
                    icon="badge"
                    label="Contacto de acceso"
                    value={[ticket.location_access_contact, ticket.location_access_contact_title]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ) : null}
                {ticket.location_notes?.trim() ? (
                  <DetailRow icon="info-outline" label="Notas de sede" value={ticket.location_notes.trim()} />
                ) : null}
                {ticket.notes?.trim() ? (
                  <DetailRow icon="notes" label="Indicaciones" value={ticket.notes.trim()} />
                ) : null}

                <View style={styles.footer}>
                  <Text style={styles.ticketNo}>{ticket.number}</Text>
                  <Text style={styles.status}>{statusLabel(ticket)}</Text>
                  {URGENCY_LABEL[urgent ? "urgent" : "normal"] ? (
                    <Text style={styles.urgency}>{URGENCY_LABEL[urgent ? "urgent" : "normal"]}</Text>
                  ) : null}
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  canOpenCarousel
                    ? "Ver fotos del equipo y del pedido"
                    : "Sin fotos disponibles"
                }
                disabled={!canOpenCarousel}
                onPress={(event) => {
                  event.stopPropagation?.();
                  if (canOpenCarousel) setCarouselOpen(true);
                }}
                style={({ pressed }) => [
                  styles.printerCol,
                  pressed && canOpenCarousel && { opacity: 0.88 },
                  !canOpenCarousel && { opacity: 0.85 },
                ]}
              >
                {coverUri ? (
                  <Image
                    source={{ uri: coverUri }}
                    style={styles.printerImage}
                    resizeMode="contain"
                    accessibilityLabel={ticket.equipment_name || "Impresora"}
                  />
                ) : (
                  <View style={styles.printerFallback}>
                    <Icon name={requestCount > 0 ? "photo-library" : "print"} size={36} color={stitch.secondary} />
                  </View>
                )}
                {slides.length > 0 ? (
                  <View style={styles.photoBadge}>
                    <Icon name="collections" size={12} color="#fff" />
                    <Text style={styles.photoBadgeText}>{slides.length}</Text>
                  </View>
                ) : null}
                {canOpenCarousel ? (
                  <Text style={styles.photoHint} numberOfLines={1}>
                    {requestCount > 0 && !coverUri
                      ? `${requestCount} del pedido`
                      : requestCount > 0
                        ? `+${requestCount} del pedido`
                        : "Ver fotos"}
                  </Text>
                ) : (
                  <Text style={styles.photoHint} numberOfLines={1}>
                    Sin fotos
                  </Text>
                )}
              </Pressable>
            </View>

            <View style={styles.actions}>
              {canMaps ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={(event) => {
                    event.stopPropagation?.();
                    void openInGoogleMaps(ticket);
                  }}
                  style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.8 }]}
                >
                  <Icon name="map" size={18} color={stitch.tertiaryContainer} />
                  <Text style={styles.actionText}>Mapa</Text>
                </Pressable>
              ) : null}
              {phone ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={(event) => {
                    event.stopPropagation?.();
                    void openPhoneCall(phone);
                  }}
                  style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.8 }]}
                >
                  <Icon name="call" size={18} color={stitch.primary} />
                  <Text style={styles.actionText}>Llamar</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={onPress}
                style={({ pressed }) => [styles.actionBtnPrimary, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.actionTextPrimary}>Abrir visita</Text>
                <Icon name="chevron-right" size={18} color="#fff" />
              </Pressable>
            </View>
          </>
        )}
      </View>
    </Card>
  );

  return (
    <>
      {completed ? (
        <View style={styles.doneWrap}>{cardInner}</View>
      ) : (
        <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.94 }}>
          {cardInner}
        </Pressable>
      )}

      <PhotoCarouselModal
        visible={carouselOpen}
        slides={slides}
        onClose={() => setCarouselOpen(false)}
      />
    </>
  );
}

export default function TechTickets() {
  const dayKey = bogotaDateKey();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const token = await readToken();
        if (!token) return;
        try {
          const res = await loadTickets(token);
          setTickets(techTicketsListForDay(res.tickets, dayKey));
          setError("");
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo cargar");
        }
      })();
    }, [dayKey]),
  );

  return (
    <Screen header={<AppHeader />}>
      <View style={styles.dateBlock}>
        <Text style={styles.dateEyebrow}>Tickets del día</Text>
        <Text style={styles.dateTitle}>{formatBogotaFullDate(dayKey)}</Text>
        <Text style={styles.dateMeta}>
          {tickets.length} parada(s) · {APP_UTC_OFFSET_LABEL}
        </Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {tickets.length === 0 && !error ? (
        <View style={styles.empty}>
          <Image
            source={require("../../assets/teki-empty.png")}
            style={styles.panda}
            resizeMode="contain"
            accessibilityLabel="Teki"
          />
          <Text style={styles.emptyTitle}>Sin paradas hoy</Text>
          <Text style={styles.emptySub}>Cuando te asignen ruta aparecerán aquí con el detalle.</Text>
        </View>
      ) : null}

      {tickets.map((ticket, index) => {
        const activeIndex =
          tickets
            .filter((row) => row.visit_status !== "completed")
            .findIndex((row) => row.id === ticket.id) + 1;
        const activeTotal = tickets.filter((row) => row.visit_status !== "completed").length;
        const completed = ticket.visit_status === "completed";
        return (
          <StopDetailCard
            key={ticket.id}
            ticket={ticket}
            stopNumber={completed ? index + 1 : activeIndex}
            total={completed ? tickets.length : activeTotal}
            onPress={() => {
              if (completed) return;
              router.push(`/tech/ticket/${ticket.id}?stop=${activeIndex}&of=${activeTotal}`);
            }}
          />
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  dateBlock: { gap: 2, marginBottom: 4 },
  dateEyebrow: { ...type.labelSm, color: stitch.secondary, textTransform: "uppercase" },
  dateTitle: { ...type.headlineMd, color: stitch.onSurface, textTransform: "capitalize" },
  dateMeta: { ...type.bodyMd, color: stitch.secondary, fontSize: 14 },
  error: { ...type.bodyMd, color: stitch.primary, fontWeight: "600" },
  empty: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  panda: { width: 160, height: 160 },
  emptyTitle: { ...type.headlineMd, color: stitch.onSurface, textAlign: "center" },
  emptySub: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
  doneWrap: { opacity: 0.78 },
  card: { padding: 0, overflow: "hidden", gap: 0 },
  cardDone: {
    backgroundColor: stitch.surfaceContainer,
    borderColor: stitch.surfaceContainerHigh,
  },
  banner: { paddingHorizontal: 14, paddingVertical: 8 },
  bannerUrgent: { backgroundColor: stitch.error },
  bannerNormal: { backgroundColor: stitch.tertiaryContainer },
  bannerDone: { backgroundColor: stitch.secondary },
  bannerText: { ...type.labelSm, color: "#fff", letterSpacing: 0.4 },
  body: { padding: 14, gap: 12 },
  badgesCol: { alignItems: "flex-end", gap: 6 },
  titleDone: { color: stitch.secondary },
  metaDone: { color: stitch.secondary },
  mainRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 12,
  },
  detailsCol: {
    flex: 1,
    minWidth: 0,
    gap: 10,
  },
  printerCol: {
    width: 118,
    flexShrink: 0,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 6,
    borderRadius: radius.md,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    minHeight: 148,
    gap: 4,
  },
  photoBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: "rgba(26,28,28,0.78)",
  },
  photoBadgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  photoHint: {
    ...type.labelSm,
    color: stitch.secondary,
    letterSpacing: 0,
    fontSize: 10,
    textAlign: "center",
  },
  titleRow: { flexDirection: "row", justifyContent: "space-between", gap: 10, alignItems: "flex-start" },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...type.headlineMd, fontSize: 18, lineHeight: 24, color: stitch.onSurface },
  subtitle: { ...type.bodyMd, color: stitch.secondary },
  detailRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  detailTextCol: { flex: 1, minWidth: 0, gap: 2 },
  detailLabel: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0 },
  detailValue: { ...type.bodyMd, fontSize: 14, lineHeight: 20, color: stitch.onSurface },
  footer: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  ticketNo: { ...type.labelSm, color: stitch.onSurfaceVariant },
  status: { ...type.labelSm, color: stitch.secondary },
  urgency: { ...type.labelSm, color: stitch.primary },
  printerImage: {
    width: 104,
    height: 140,
  },
  printerFallback: {
    width: 104,
    height: 140,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.sm,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: stitch.surfaceContainer,
  },
  actionText: { ...type.labelMd, color: stitch.onSurface },
  actionBtnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: stitch.primaryContainer,
    marginLeft: "auto",
  },
  actionTextPrimary: { ...type.labelMd, color: "#fff", fontWeight: "700" },
});
