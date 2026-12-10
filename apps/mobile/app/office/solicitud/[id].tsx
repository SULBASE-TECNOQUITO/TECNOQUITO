import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  loadTicketReport,
  loadTickets,
  mediaObjectUrl,
  transitionTicket,
  uploadDeliveryPhoto,
  type Ticket,
  type TicketEvent,
} from "../../../src/api";
import { Badge, Card, Icon, PrimaryButton, Screen, statusLabel } from "../../../src/chrome";
import { pickImageFile } from "../../../src/pick-media";
import { SentSuccessOverlay } from "../../../src/sent-success";
import { openPhoneCall, openWhatsApp } from "../../../src/geo";
import { PhotoEvidence } from "../../../src/photo-carousel";
import { RouteStopsMap } from "../../../src/route-stops-map";
import { readToken } from "../../../src/session";
import { formatBogotaDate, formatBogotaDateTime } from "../../../src/time-bogota";
import {
  SUPPLY_STATUS_LABEL,
  TICKET_TYPE_LABEL,
  VISIT_STATUS_LABEL,
  radius,
  space,
  stitch,
  type,
} from "../../../src/theme";

const NOTES_TRAILER_RE =
  /\n\n(?:Preferencia de visita \(solo guía\):|Envío inmediato:)[\s\S]*$/i;

function splitClientNotes(raw?: string | null): {
  body: string;
  clientDay: string | null;
  clientTime: string | null;
} {
  const text = raw?.trim() || "";
  if (!text) return { body: "", clientDay: null, clientTime: null };
  const match = text.match(NOTES_TRAILER_RE);
  if (!match || match.index == null) return { body: text, clientDay: null, clientTime: null };

  const body = text.slice(0, match.index).trim();
  const trailer = match[0].replace(/^\n\n/, "").trim();

  let clientDay: string | null = null;
  let clientTime: string | null = null;

  const prefMatch = trailer.match(/Preferencia de visita \(solo guía\):\s*([^\n.]+)/i);
  if (prefMatch?.[1]) {
    const rawPref = prefMatch[1].trim();
    const timeMatch = rawPref.match(/\b(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)\b/i);
    if (timeMatch?.[1]) {
      clientTime = timeMatch[1].trim();
      const dayPart = rawPref.replace(timeMatch[0], "").trim().replace(/[,\-·]+$/, "").trim();
      if (dayPart) clientDay = dayPart;
    } else if (rawPref) {
      clientDay = rawPref;
    }
  }

  return { body, clientDay, clientTime };
}

function parsePhotos(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
  } catch {
    return [];
  }
}

function equipmentImageKey(ticket: Ticket): string | null {
  const raw = ticket.equipment_image_keys_json;
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0].trim()) {
      return parsed[0].trim();
    }
  } catch {
    return null;
  }
  return null;
}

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
}: {
  label: string;
  at: string | null;
  active: boolean;
  cancelled?: boolean;
  index: number;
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
    <Animated.View style={[styles.timeRow, { opacity: anim, transform: [{ translateY }] }]}>
      <View
        style={[
          styles.timeDot,
          at || active ? styles.timeDotOn : null,
          cancelled ? styles.timeDotCancel : null,
          active && !cancelled ? styles.timeDotActive : null,
        ]}
      />
      <View style={styles.timeCopy}>
        <Text
          style={[
            styles.timeLabel,
            at || active ? styles.timeLabelOn : null,
            cancelled ? styles.timeLabelCancel : null,
          ]}
        >
          {label}
        </Text>
        <Text style={styles.timeValue}>{at ? formatBogotaDateTime(at) : "Pendiente"}</Text>
      </View>
    </Animated.View>
  );
}

function RequestStatusTimes({ ticket, events }: { ticket: Ticket; events: TicketEvent[] }) {
  const supply = ticket.type === "supplies";
  const current = supply ? ticket.supply_status || "requested" : ticket.visit_status || "requested";
  const labels = supply ? SUPPLY_STATUS_LABEL : VISIT_STATUS_LABEL;
  const steps = supply ? SUPPLY_TIME_STEPS : VISIT_TIME_STEPS;

  const rows: { key: string; label: string; at: string | null; active: boolean; cancelled?: boolean }[] =
    steps.map((step) => {
      const eventAt = firstEventAt(events, step);
      const fallbackAt = step === "requested" ? ticket.created_at ?? null : null;
      return {
        key: step,
        label: labels[step] ?? step,
        at: eventAt || fallbackAt,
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

  return (
    <View style={styles.timeWrap}>
      <Text style={styles.blockTitle}>Tiempos de la solicitud</Text>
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
    </View>
  );
}

export default function OfficeRequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [allTickets, setAllTickets] = useState<Ticket[]>([]);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [error, setError] = useState("");
  const [advancing, setAdvancing] = useState(false);
  const [deliveredDone, setDeliveredDone] = useState(false);

  const nextSupplyStep = useMemo(() => {
    if (!ticket || ticket.type !== "supplies") return null;
    if (ticket.supply_status === "requested") {
      return { to: "preparing", label: "Marcar en preparación", icon: "inventory-2" as const };
    }
    if (ticket.supply_status === "preparing") {
      return { to: "dispatched", label: "Marcar despachado", icon: "local-shipping" as const };
    }
    if (ticket.supply_status === "dispatched") {
      return { to: "delivered", label: "Marcar entregado", icon: "check-circle" as const };
    }
    return null;
  }, [ticket]);

  async function advanceSupply() {
    if (!ticket || !nextSupplyStep) return;
    setAdvancing(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) return;
      let deliveryPhotoKey: string | undefined;
      if (nextSupplyStep.to === "delivered") {
        // Foto obligatoria de entrega: sin ella no se marca como entregado.
        const file = await pickImageFile();
        if (!file) {
          setError("Para marcar como entregado debes tomar la foto de entrega.");
          return;
        }
        deliveryPhotoKey = await uploadDeliveryPhoto(token, ticket.id, file, file.type || "image/jpeg");
      }
      await transitionTicket(token, ticket.id, nextSupplyStep.to, undefined, deliveryPhotoKey);
      if (nextSupplyStep.to === "delivered") {
        setDeliveredDone(true);
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el estado");
    } finally {
      setAdvancing(false);
    }
  }

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    try {
      const [listRes, reportRes] = await Promise.all([
        loadTickets(token),
        loadTicketReport(token, id).catch(() => null),
      ]);
      setAllTickets(listRes.tickets);
      const found = listRes.tickets.find((row) => row.id === id) ?? reportRes?.ticket ?? null;
      setTicket(found);
      setEvents(reportRes?.events ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar la solicitud");
    }
  }, [id]);

  useEffect(() => {
    setTicket(null);
    setEvents([]);
    setError("");
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const imageKey = useMemo(() => (ticket ? equipmentImageKey(ticket) : null), [ticket]);
  const photoUrls = useMemo(
    () => parsePhotos(ticket?.request_photo_keys_json).map((key) => mediaObjectUrl(key)),
    [ticket?.request_photo_keys_json],
  );
  const notesSplit = useMemo(() => splitClientNotes(ticket?.notes), [ticket?.notes]);
  const phone = ticket?.location_phone?.trim() || null;
  const contact =
    ticket?.location_access_contact?.trim() || ticket?.contact_name?.trim() || null;
  const hasCoords =
    typeof ticket?.latitude === "number" &&
    typeof ticket?.longitude === "number" &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude);

  const printerHistory = useMemo(() => {
    if (!ticket?.equipment_id) return [];
    return allTickets
      .filter((row) => row.equipment_id === ticket.equipment_id)
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  }, [allTickets, ticket?.equipment_id]);

  if (deliveredDone) {
    return (
      <SentSuccessOverlay
        title="Pedido entregado"
        subtitle="La foto de entrega quedó registrada."
        onDone={() => setDeliveredDone(false)}
      />
    );
  }

  return (
    <Screen>
      <Pressable
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/office?section=calendar");
        }}
        style={styles.back}
        hitSlop={8}
      >
        <Icon name="arrow-back" size={22} color={stitch.onSurface} />
        <Text style={styles.backText}>Volver</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {ticket ? (
        <>
          <View style={[styles.hero, imageKey ? styles.heroWhite : null]}>
            {imageKey ? (
              <Image
                source={{ uri: mediaObjectUrl(imageKey) }}
                style={styles.heroImage}
                resizeMode="contain"
              />
            ) : (
              <Icon name="print" size={56} color="#fff" />
            )}
          </View>

          <View style={styles.header}>
            <Text style={styles.number}>{ticket.number}</Text>
            <Badge text={TICKET_TYPE_LABEL[ticket.type] ?? ticket.type} tone="type" />
          </View>
          <Text style={styles.status}>{statusLabel(ticket)}</Text>

          {nextSupplyStep ? (
            <View style={styles.supplyAction}>
              <PrimaryButton
                title={advancing ? "Actualizando…" : nextSupplyStep.label}
                icon={nextSupplyStep.icon}
                disabled={advancing}
                onPress={() => void advanceSupply()}
              />
            </View>
          ) : null}

          <Card style={styles.block}>
            {ticket.urgency === "urgent" ? (
              <Text style={styles.priorityUrgent}>Prioritario</Text>
            ) : (
              <Text style={styles.priorityNormal}>Normal</Text>
            )}
            {ticket.client_name ? (
              <View style={styles.metaRow}>
                <Icon name="business" size={18} color={stitch.secondary} />
                <Text style={styles.meta}>{ticket.client_name}</Text>
              </View>
            ) : null}
            <View style={styles.metaRow}>
              <Icon name="print" size={18} color={stitch.secondary} />
              <Text style={styles.meta}>
                {ticket.equipment_name || "Equipo"}
                {ticket.equipment_serial ? ` · N/S ${ticket.equipment_serial}` : ""}
              </Text>
            </View>
            {ticket.location_label || ticket.address ? (
              <View style={styles.metaRow}>
                <Icon name="location-on" size={18} color={stitch.secondary} />
                <Text style={styles.meta}>
                  {[ticket.location_label, ticket.address].filter(Boolean).join(" · ")}
                </Text>
              </View>
            ) : null}
            <View style={styles.metaRow}>
              <Icon name="person" size={18} color={stitch.secondary} />
              <Text style={styles.meta}>{ticket.technician_name || "Técnico por asignar"}</Text>
            </View>

            <View style={styles.explain}>
              <Text style={styles.blockTitle}>Qué sucede</Text>
              <Text style={styles.explainText}>
                {notesSplit.body || "Sin descripción adicional."}
              </Text>
            </View>

            {notesSplit.clientDay || notesSplit.clientTime ? (
              <View style={styles.clientSchedule}>
                <Text style={styles.blockTitle}>Fecha</Text>
                {notesSplit.clientDay ? (
                  <Text style={styles.clientScheduleRow}>
                    <Text style={styles.clientScheduleLabel}>Día (cliente): </Text>
                    {notesSplit.clientDay}
                  </Text>
                ) : null}
                {notesSplit.clientTime ? (
                  <Text style={styles.clientScheduleRow}>
                    <Text style={styles.clientScheduleLabel}>Hora (cliente): </Text>
                    {notesSplit.clientTime}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Card>

          {hasCoords ? (
            <Card style={styles.block}>
              <Text style={styles.blockTitle}>Ubicación en el mapa</Text>
              <View style={styles.mapWrap}>
                <RouteStopsMap
                  stops={[
                    {
                      id: ticket.id,
                      stopNumber: 1,
                      latitude: ticket.latitude as number,
                      longitude: ticket.longitude as number,
                      urgent: ticket.urgency === "urgent",
                    },
                  ]}
                  followFocus
                  focusStopId={ticket.id}
                  style={styles.map}
                />
              </View>
              {ticket.address ? <Text style={styles.mapAddress}>{ticket.address}</Text> : null}
            </Card>
          ) : null}

          {phone ? (
            <Card style={styles.block}>
              <Text style={styles.blockTitle}>Contacto sede</Text>
              {contact ? (
                <Text style={styles.contactName} numberOfLines={1}>
                  {contact}
                  {ticket.location_access_contact_title?.trim()
                    ? ` · ${ticket.location_access_contact_title.trim()}`
                    : ""}
                </Text>
              ) : null}
              <Text style={styles.contactPhone}>{phone}</Text>
              <View style={styles.contactActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Escribir por WhatsApp"
                  onPress={() =>
                    void openWhatsApp(
                      phone,
                      `Hola, te escribimos de TecnoQuito sobre ${ticket.number}.`,
                    )
                  }
                  style={({ pressed }) => [
                    styles.contactBtn,
                    styles.contactBtnWhatsapp,
                    pressed && { opacity: 0.88 },
                  ]}
                >
                  <Icon name="chat" size={18} color="#fff" />
                  <Text style={styles.contactBtnText}>WhatsApp</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Llamar"
                  onPress={() => void openPhoneCall(phone)}
                  style={({ pressed }) => [
                    styles.contactBtn,
                    styles.contactBtnCall,
                    pressed && { opacity: 0.88 },
                  ]}
                >
                  <Icon name="call" size={18} color="#fff" />
                  <Text style={styles.contactBtnText}>Llamar</Text>
                </Pressable>
              </View>
            </Card>
          ) : null}

          {printerHistory.length > 0 ? (
            <Card style={styles.block}>
              <Text style={styles.blockTitle}>Historial de la impresora</Text>
              <View style={styles.table}>
                <View style={styles.tableHead}>
                  <Text style={[styles.tableHeadCell, styles.colDate]}>Fecha</Text>
                  <Text style={[styles.tableHeadCell, styles.colTicket]}>Ticket</Text>
                  <Text style={[styles.tableHeadCell, styles.colStatus]}>Estado</Text>
                </View>
                {printerHistory.map((row) => {
                  const isCurrent = row.id === ticket.id;
                  return (
                    <Pressable
                      key={row.id}
                      onPress={() => {
                        router.navigate({
                          pathname: "/office/visita/[ticketId]",
                          params: {
                            ticketId: row.id,
                            fromSolicitud: ticket.id,
                          },
                        });
                      }}
                      style={[styles.tableRow, isCurrent && styles.tableRowCurrent]}
                    >
                      <Text style={[styles.tableCell, styles.colDate]} numberOfLines={1}>
                        {row.created_at ? formatBogotaDate(row.created_at) : "—"}
                      </Text>
                      <Text style={[styles.tableCell, styles.colTicket, styles.tableCellBold]} numberOfLines={1}>
                        {row.number}
                      </Text>
                      <Text style={[styles.tableCell, styles.colStatus]} numberOfLines={1}>
                        {statusLabel(row)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          ) : null}

          {photoUrls.length > 0 ? (
            <Card style={styles.block}>
              <PhotoEvidence urls={photoUrls} title="Fotos del pedido" />
            </Card>
          ) : null}

          {ticket.delivery_photo_key ? (
            <Card style={styles.block}>
              <PhotoEvidence
                urls={[mediaObjectUrl(ticket.delivery_photo_key)]}
                title="Foto de entrega"
              />
            </Card>
          ) : null}

          <Card style={styles.block}>
            <RequestStatusTimes ticket={ticket} events={events} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 4,
    marginBottom: space.sm,
  },
  backText: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  error: { ...type.bodyMd, color: stitch.primary, marginBottom: space.sm },
  hero: {
    height: 180,
    borderRadius: radius.lg,
    backgroundColor: stitch.primary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: space.md,
  },
  heroWhite: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    padding: space.sm,
  },
  heroImage: { width: "100%", height: "100%" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
  },
  number: { ...type.headlineMd, color: stitch.onSurface },
  status: { ...type.bodyMd, color: stitch.secondary, marginBottom: space.md },
  supplyAction: { marginBottom: space.md },
  block: { gap: space.sm, marginBottom: space.md },
  priorityUrgent: { ...type.labelSm, color: stitch.primary, fontWeight: "700" },
  priorityNormal: { ...type.labelSm, color: stitch.secondary, fontWeight: "600" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  meta: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  clientSchedule: {
    gap: 4,
    paddingTop: space.xs,
    borderTopWidth: 1,
    borderTopColor: stitch.outlineVariant,
  },
  clientScheduleRow: { ...type.bodyMd, color: stitch.onSurface },
  clientScheduleLabel: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  explain: { gap: 4, paddingTop: space.xs, borderTopWidth: 1, borderTopColor: stitch.outlineVariant },
  blockTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  explainText: { ...type.bodyMd, color: stitch.onSurface },
  contactName: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  contactPhone: { ...type.bodyMd, color: stitch.secondary },
  contactActions: { flexDirection: "row", gap: space.sm, marginTop: 4 },
  contactBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  contactBtnWhatsapp: { backgroundColor: "#16a34a" },
  contactBtnCall: { backgroundColor: stitch.tertiaryContainer },
  contactBtnText: { ...type.labelMd, color: "#fff", fontWeight: "700" },
  mapWrap: {
    height: 220,
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  map: { flex: 1 },
  mapAddress: { ...type.bodySm, color: stitch.secondary },
  table: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  tableHead: {
    flexDirection: "row",
    backgroundColor: stitch.surfaceContainerLow,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: stitch.outlineVariant,
  },
  tableHeadCell: { ...type.labelSm, color: stitch.secondary, fontWeight: "700" },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  tableRowCurrent: {
    backgroundColor: stitch.surfaceContainerLow,
  },
  tableCell: { ...type.bodySm, color: stitch.onSurface },
  tableCellBold: { fontWeight: "600" },
  colDate: { flex: 1.1 },
  colTicket: { flex: 1.1 },
  colType: { flex: 1 },
  colStatus: { flex: 1 },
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
});
