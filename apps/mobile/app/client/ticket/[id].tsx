import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  loadTicketLiveLocation,
  loadTicketReport,
  loadTickets,
  mediaObjectUrl,
  setTicketRequestPhotos,
  transitionTicket,
  updateTicket,
  uploadTicketRequestPhoto,
  type Ticket,
  type TicketEvent,
  type TicketLiveLocationResponse,
} from "../../../src/api";
import {
  Badge,
  Card,
  Icon,
  OutlineButton,
  PrimaryButton,
  Screen,
  statusLabel,
  ticketStatus,
} from "../../../src/chrome";
import { PhotoEvidence } from "../../../src/photo-carousel";
import { pickImages } from "../../../src/pick-media";
import { readToken } from "../../../src/session";
import { TechTrackerMap } from "../../../src/tech-tracker-map";
import { formatBogotaDateTime } from "../../../src/time-bogota";
import {
  SUPPLY_STATUS_LABEL,
  TICKET_TYPE_LABEL,
  VISIT_STATUS_LABEL,
  radius,
  space,
  stitch,
  type,
} from "../../../src/theme";

const MAX_PHOTOS = 6;

const NOTES_TRAILER_RE =
  /\n\n(?:Preferencia de visita \(solo guía\):|Envío inmediato:)[\s\S]*$/i;

/** Separa la descripción del cliente del pie interno (preferencia / envío). */
function splitClientNotes(raw?: string | null): { body: string; trailer: string } {
  const text = raw?.trim() || "";
  if (!text) return { body: "", trailer: "" };
  const match = text.match(NOTES_TRAILER_RE);
  if (!match || match.index == null) return { body: text, trailer: "" };
  return {
    body: text.slice(0, match.index).trim(),
    trailer: match[0].replace(/^\n\n/, "").trim(),
  };
}

function joinClientNotes(body: string, trailer: string): string | null {
  const main = body.trim();
  const foot = trailer.trim();
  if (!main && !foot) return null;
  if (!foot) return main || null;
  if (!main) return foot;
  return `${main}\n\n${foot}`;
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

const EDIT_WINDOW_MS = 30 * 60 * 1000;

function isStillRequested(ticket: Ticket): boolean {
  return ticket.visit_status === "requested" || ticket.supply_status === "requested";
}

function editDeadlineMs(ticket: Ticket): number | null {
  if (!isStillRequested(ticket) || !ticket.created_at) return null;
  const created = Date.parse(ticket.created_at);
  if (Number.isNaN(created)) return null;
  return created + EDIT_WINDOW_MS;
}

function isEditable(ticket: Ticket, nowMs = Date.now()): boolean {
  const deadline = editDeadlineMs(ticket);
  if (deadline == null) return false;
  return nowMs < deadline;
}

function canCancelTicket(ticket: Ticket): boolean {
  // Hasta programado inclusive; en camino (o más) ya no.
  if (ticket.type === "supplies") {
    return ticket.supply_status === "requested" || ticket.supply_status === "preparing";
  }
  return ticket.visit_status === "requested" || ticket.visit_status === "scheduled";
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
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
  const steps = supply ? SUPPLY_TIME_STEPS : VISIT_TIME_STEPS;
  const labels = supply ? SUPPLY_STATUS_LABEL : VISIT_STATUS_LABEL;
  const current = ticketStatus(ticket);
  const cancelled = current === "cancelled";

  const rows = steps.map((status) => {
    let at: string | null = null;
    if (status === "requested") {
      at = firstEventAt(events, "requested") || ticket.created_at || null;
    } else if (status === "scheduled") {
      at = firstEventAt(events, "scheduled") || ticket.scheduled_at || null;
    } else {
      at = firstEventAt(events, status);
    }
    return {
      status,
      label: labels[status] || status,
      at,
      active: current === status,
    };
  });

  const cancelledAt = cancelled ? firstEventAt(events, "cancelled") : null;
  const doneCount = rows.filter((row) => Boolean(row.at)).length;
  const progressTarget =
    cancelled || rows.length <= 1
      ? 0
      : Math.max(0, (Math.max(doneCount, current === "cancelled" ? 0 : 1) - 1) / (rows.length - 1));

  const [trackH, setTrackH] = useState(0);
  const fill = useRef(new Animated.Value(0)).current;
  const signature = `${ticket.id}|${rows.map((r) => `${r.status}:${r.at ?? ""}`).join("|")}|${cancelledAt ?? ""}`;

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
        {rows.map((row, index) => (
          <StatusTimeRow
            key={row.status}
            label={row.label}
            at={row.at}
            active={row.active}
            index={index}
          />
        ))}
        {cancelledAt ? (
          <StatusTimeRow
            label="Cancelado"
            at={cancelledAt}
            active
            cancelled
            index={rows.length}
          />
        ) : null}
      </View>
    </View>
  );
}

export default function ClientTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [notesTrailer, setNotesTrailer] = useState("");
  const [urgencyDraft, setUrgencyDraft] = useState<"normal" | "urgent">("normal");
  const [photosDraft, setPhotosDraft] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const markDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);

  const syncDrafts = useCallback(
    (row: Ticket) => {
      const parts = splitClientNotes(row.notes);
      setNotesDraft(parts.body);
      setNotesTrailer(parts.trailer);
      setUrgencyDraft(row.urgency === "urgent" ? "urgent" : "normal");
      setPhotosDraft(parsePhotos(row.request_photos_json));
      markDirty(false);
    },
    [markDirty],
  );

  const [liveLoc, setLiveLoc] = useState<TicketLiveLocationResponse["location"]>(null);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    try {
      const list = await loadTickets(token);
      const found = list.tickets.find((row) => row.id === id) ?? null;
      setTicket(found);
      if (found && !dirtyRef.current) syncDrafts(found);
      try {
        const detail = await loadTicketReport(token, id);
        setEvents(detail.events ?? []);
        if (detail.ticket) {
          const next = detail.ticket as Ticket;
          setTicket(next);
          if (!dirtyRef.current) syncDrafts(next);
        }
      } catch {
        setEvents([]);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    }
  }, [id, syncDrafts]);

  useEffect(() => {
    if (!ticket || ticket.visit_status !== "en_route") {
      setLiveLoc(null);
      return;
    }
    let alive = true;
    async function poll() {
      if (Platform.OS === "web" && typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const token = await readToken();
      if (!token || !alive || !ticket) return;
      try {
        const res = await loadTicketLiveLocation(token, ticket.id);
        if (!alive) return;
        if (!res.active) {
          setLiveLoc(null);
          if (res.status && res.status !== "en_route") {
            void reload();
          }
          return;
        }
        setLiveLoc(res.location);
      } catch {
        // Silencioso: conserva la última ubicación conocida.
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 15_000);
    const onVis = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void poll();
      }
    };
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVis);
    }
    return () => {
      alive = false;
      clearInterval(timer);
      if (Platform.OS === "web" && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVis);
      }
    };
  }, [ticket?.id, ticket?.visit_status, reload]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const showEditCountdown = Boolean(ticket && isStillRequested(ticket));
  const editRemainingMs = useMemo(() => {
    if (!ticket) return 0;
    const deadline = editDeadlineMs(ticket);
    if (deadline == null) return 0;
    return Math.max(0, deadline - nowMs);
  }, [ticket, nowMs]);

  useEffect(() => {
    if (!showEditCountdown) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [showEditCountdown, ticket?.id, ticket?.created_at, ticket?.visit_status, ticket?.supply_status]);

  useEffect(() => {
    if (ticket && !isEditable(ticket, nowMs)) setEditing(false);
  }, [ticket, nowMs]);

  const photoUrls = useMemo(
    () => (editing ? photosDraft : parsePhotos(ticket?.request_photos_json)).map((key) => mediaObjectUrl(key)),
    [editing, photosDraft, ticket?.request_photos_json],
  );
  const imageKey = ticket ? equipmentImageKey(ticket) : null;
  const status = ticket ? ticketStatus(ticket) : "";
  const canEdit = Boolean(ticket && isEditable(ticket, nowMs));
  const canCancel = Boolean(ticket && canCancelTicket(ticket));

  async function cancel() {
    const token = await readToken();
    if (!token || !ticket) return;
    const ok =
      typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm("¿Cancelar esta solicitud?")
        : true;
    if (!ok) return;
    setBusy(true);
    setMessage("");
    try {
      await transitionTicket(token, ticket.id, "cancelled");
      setMessage("Solicitud cancelada");
      setEditing(false);
      markDirty(false);
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo cancelar");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdits() {
    const token = await readToken();
    if (!token || !ticket) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await updateTicket(token, ticket.id, {
        notes: joinClientNotes(notesDraft, notesTrailer),
        urgency: urgencyDraft,
      });
      await setTicketRequestPhotos(token, ticket.id, photosDraft);
      markDirty(false);
      setEditing(false);
      setMessage("Pedido actualizado");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  async function addPhotos() {
    if (!ticket || photosDraft.length >= MAX_PHOTOS) return;
    const token = await readToken();
    if (!token) return;
    const remaining = MAX_PHOTOS - photosDraft.length;
    const files = await pickImages(remaining);
    if (!files.length) return;
    setBusy(true);
    setMessage("");
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        const key = await uploadTicketRequestPhoto(token, ticket.id, file, file.type || "image/jpeg");
        uploaded.push(key);
      }
      setPhotosDraft((prev) => [...prev, ...uploaded].slice(0, MAX_PHOTOS));
      markDirty(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron subir las fotos");
    } finally {
      setBusy(false);
    }
  }

  function removePhoto(key: string) {
    setPhotosDraft((prev) => prev.filter((item) => item !== key));
    markDirty(true);
  }

  function startEditing() {
    if (!ticket) return;
    syncDrafts(ticket);
    setEditing(true);
    setMessage("");
  }

  function cancelEditing() {
    if (ticket) syncDrafts(ticket);
    setEditing(false);
    setMessage("");
  }

  return (
    <Screen>
      <Pressable
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/client");
        }}
        style={styles.back}
        hitSlop={8}
      >
        <Icon name="arrow-back" size={22} color={stitch.onSurface} />
        <Text style={styles.backText}>Volver</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {showEditCountdown && editRemainingMs > 0 ? (
        <View style={styles.countdownCard}>
          <Text style={styles.countdownTitle}>Tiempo para modificar</Text>
          <Text style={styles.countdownClock}>{formatCountdown(editRemainingMs)}</Text>
        </View>
      ) : null}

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

          <Card style={styles.block}>
            {(editing ? urgencyDraft : ticket.urgency) === "urgent" ? (
              <Text style={styles.priorityUrgent}>Prioritario</Text>
            ) : (
              <Text style={styles.priorityNormal}>Normal</Text>
            )}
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

            {editing ? (
              <View style={styles.editBlock}>
                <Text style={styles.blockTitle}>Qué sucede</Text>
                <TextInput
                  value={notesDraft}
                  onChangeText={(value) => {
                    setNotesDraft(value);
                    markDirty(true);
                  }}
                  style={[styles.input, styles.multiline]}
                  multiline
                  placeholder="Describe el problema o lo que necesitas"
                  placeholderTextColor={stitch.secondary}
                />
                <Text style={styles.blockTitle}>Urgencia</Text>
                <View style={styles.urgencyRow}>
                  <Pressable
                    onPress={() => {
                      setUrgencyDraft("normal");
                      markDirty(true);
                    }}
                    style={[styles.urgencyChip, urgencyDraft === "normal" ? styles.urgencyChipOn : null]}
                  >
                    <Text style={[styles.urgencyText, urgencyDraft === "normal" ? styles.urgencyTextOn : null]}>
                      Normal
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setUrgencyDraft("urgent");
                      markDirty(true);
                    }}
                    style={[styles.urgencyChip, urgencyDraft === "urgent" ? styles.urgencyChipOn : null]}
                  >
                    <Text style={[styles.urgencyText, urgencyDraft === "urgent" ? styles.urgencyTextOn : null]}>
                      Urgente
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.explain}>
                <Text style={styles.blockTitle}>Qué sucede</Text>
                <Text style={styles.explainText}>
                  {splitClientNotes(ticket.notes).body || "Sin descripción adicional."}
                </Text>
              </View>
            )}
          </Card>

          {ticket.visit_status === "en_route" ? (
            <Card style={styles.block}>
              <View style={styles.liveHead}>
                <Text style={styles.blockTitle}>Técnico en camino</Text>
                <Text style={styles.liveBadge}>En directo</Text>
              </View>
              {liveLoc ? (
                <View style={styles.liveMapWrap}>
                  <TechTrackerMap
                    style={styles.liveMap}
                    people={[
                      {
                        id: liveLoc.technicianId,
                        label: (liveLoc.name || "T").slice(0, 2).toUpperCase(),
                        latitude: liveLoc.latitude,
                        longitude: liveLoc.longitude,
                        color: stitch.primary,
                        stale: false,
                      },
                    ]}
                    stops={
                      typeof ticket.latitude === "number" &&
                      typeof ticket.longitude === "number" &&
                      Number.isFinite(ticket.latitude) &&
                      Number.isFinite(ticket.longitude)
                        ? [
                            {
                              id: ticket.id,
                              stopNumber: 1,
                              title: ticket.location_label || "Tu sede",
                              latitude: ticket.latitude,
                              longitude: ticket.longitude,
                              color: stitch.tertiaryContainer,
                            },
                          ]
                        : []
                    }
                    focusId={liveLoc.technicianId}
                  />
                </View>
              ) : (
                <Text style={styles.liveHint}>Esperando señal GPS del técnico…</Text>
              )}
            </Card>
          ) : null}

          <Card style={styles.block}>
            <RequestStatusTimes ticket={ticket} events={events} />
          </Card>

          {/* Debajo de tiempos: fotos del pedido (carrusel). */}
          {editing ? (
            <Card style={styles.block}>
              <Text style={styles.blockTitle}>Fotos del pedido</Text>
              <View style={styles.photos}>
                {photosDraft.map((key) => (
                  <View key={key} style={styles.photoWrap}>
                    <Image source={{ uri: mediaObjectUrl(key) }} style={styles.photo} />
                    <Pressable
                      onPress={() => removePhoto(key)}
                      style={styles.photoRemove}
                      accessibilityLabel="Quitar foto"
                    >
                      <Icon name="close" size={14} color="#fff" />
                    </Pressable>
                  </View>
                ))}
                {photosDraft.length < MAX_PHOTOS ? (
                  <Pressable onPress={() => void addPhotos()} style={styles.photoAdd} disabled={busy}>
                    <Icon name="add-a-photo" size={22} color={stitch.secondary} />
                    <Text style={styles.photoAddText}>Agregar</Text>
                  </Pressable>
                ) : null}
              </View>
            </Card>
          ) : photoUrls.length > 0 ? (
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

          {canEdit && !editing ? (
            <PrimaryButton title="Modificar pedido" icon="edit" onPress={startEditing} />
          ) : null}

          {editing ? (
            <View style={styles.actions}>
              <PrimaryButton
                title={busy ? "Guardando…" : "Guardar cambios"}
                icon="save"
                onPress={() => void saveEdits()}
                disabled={busy || !dirty}
              />
              <OutlineButton title="Descartar" onPress={cancelEditing} />
            </View>
          ) : null}

          {canCancel && !editing ? (
            <PrimaryButton
              title={busy ? "Cancelando…" : "Cancelar solicitud"}
              onPress={() => void cancel()}
              disabled={busy}
            />
          ) : null}

          {message ? <Text style={styles.message}>{message}</Text> : null}
          {status === "completed" || status === "delivered" ? (
            <Text style={styles.done}>Esta solicitud ya fue atendida.</Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  liveHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  liveBadge: {
    ...type.labelSm,
    color: "#fff",
    backgroundColor: "#16a34a",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    fontWeight: "700",
  },
  liveMapWrap: {
    height: 220,
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  liveMap: { width: "100%", height: "100%" },
  liveHint: { ...type.bodySm, color: stitch.secondary },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backText: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  error: { ...type.labelMd, color: stitch.error },
  hero: {
    width: "100%",
    aspectRatio: 1.35,
    borderRadius: radius.md,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  heroWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  heroImage: { width: "100%", height: "100%" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  number: { ...type.headlineMd, color: stitch.onSurface },
  status: { ...type.bodyMd, color: stitch.secondary, marginTop: -8 },
  block: { gap: space.sm },
  blockTitle: { ...type.labelMd, color: stitch.secondary, textTransform: "uppercase" },
  priorityUrgent: {
    ...type.labelMd,
    color: stitch.error,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  priorityNormal: {
    ...type.labelMd,
    color: stitch.secondary,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  metaRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  meta: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  explain: { gap: 6, marginTop: 4 },
  explainText: { ...type.bodyMd, color: stitch.onSurface },
  countdownCard: {
    gap: 2,
    alignItems: "center",
    paddingVertical: 4,
  },
  countdownTitle: {
    ...type.labelMd,
    color: stitch.secondary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  countdownClock: {
    ...type.headlineMd,
    color: stitch.primary,
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
  },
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
  timeRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  timeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
    backgroundColor: stitch.surfaceContainerHigh,
    borderWidth: 2,
    borderColor: stitch.surfaceContainerHigh,
    zIndex: 1,
  },
  timeDotOn: { backgroundColor: stitch.primary, borderColor: stitch.primary },
  timeDotActive: {
    backgroundColor: stitch.primaryContainer,
    borderColor: stitch.primary,
    transform: [{ scale: 1.15 }],
  },
  timeDotCancel: { backgroundColor: stitch.error, borderColor: stitch.error },
  timeCopy: { flex: 1, gap: 2 },
  timeLabel: { ...type.labelMd, color: stitch.secondary, fontWeight: "600" },
  timeLabelOn: { color: stitch.onSurface },
  timeLabelCancel: { color: stitch.error },
  timeValue: { ...type.bodyMd, color: stitch.secondary },
  editBlock: { gap: space.sm, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...type.bodyMd,
    color: stitch.onSurface,
    backgroundColor: stitch.surface,
  },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  urgencyRow: { flexDirection: "row", gap: 8 },
  urgencyChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surface,
  },
  urgencyChipOn: {
    borderColor: stitch.primary,
    backgroundColor: stitch.primaryContainer,
  },
  urgencyText: { ...type.labelMd, color: stitch.secondary },
  urgencyTextOn: { color: stitch.onSurface, fontWeight: "700" },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photoWrap: { position: "relative" },
  photo: {
    width: 88,
    height: 88,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  photoRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoAdd: {
    width: 88,
    height: 88,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  photoAddText: { ...type.labelSm, color: stitch.secondary },
  actions: { gap: space.sm },
  message: { ...type.bodyMd, color: stitch.secondary },
  done: { ...type.labelMd, color: stitch.successText, textAlign: "center" },
});
