import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  authHeaders,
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
import { pickPhotos } from "../../../src/pick-media";
import { readToken } from "../../../src/session";
import { RouteStopsMap } from "../../../src/route-stops-map";
import { joinClientNotes, parseRequestPhotos, splitClientNotes } from "../../../src/ticket-request-notes";
import { TicketRequestStatusTimes } from "../../../src/ticket-request-status-times";
import { TechTrackerMap } from "../../../src/tech-tracker-map";
import { TICKET_TYPE_LABEL, radius, space, stitch, type } from "../../../src/theme";

const MAX_PHOTOS = 6;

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

const EDIT_WINDOW_MS = 10 * 60 * 1000;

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

export default function ClientTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [mediaToken, setMediaToken] = useState<string | null>(null);
  const [webPhotoBlobs, setWebPhotoBlobs] = useState<Record<string, string>>({});
  const mediaHeaders = mediaToken ? { Authorization: `Bearer ${mediaToken}` } : undefined;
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
      setPhotosDraft(parseRequestPhotos(row.request_photos_json));
      markDirty(false);
    },
    [markDirty],
  );

  const [liveLoc, setLiveLoc] = useState<TicketLiveLocationResponse["location"]>(null);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    setMediaToken(token);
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

  const activePhotoKeys = useMemo(
    () => (editing ? photosDraft : parseRequestPhotos(ticket?.request_photos_json)),
    [editing, photosDraft, ticket?.request_photos_json],
  );

  // En web <img> no manda headers Authorization; descargamos con Bearer a blob URLs locales.
  useEffect(() => {
    if (Platform.OS !== "web" || !mediaToken) return;
    const allKeys = [...activePhotoKeys, ...(ticket?.delivery_photo_key ? [ticket.delivery_photo_key] : [])];
    const missing = allKeys.filter((k) => k && !webPhotoBlobs[k]);
    if (missing.length === 0) return;
    let alive = true;
    void (async () => {
      const next: Record<string, string> = {};
      for (const key of missing) {
        try {
          const res = await fetch(mediaObjectUrl(key), { headers: authHeaders(mediaToken) });
          if (!res.ok) continue;
          const blob = await res.blob();
          next[key] = URL.createObjectURL(blob);
        } catch {
          /* ignore */
        }
      }
      if (alive && Object.keys(next).length > 0) {
        setWebPhotoBlobs((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [activePhotoKeys, ticket?.delivery_photo_key, mediaToken, webPhotoBlobs]);

  const photoUriFor = useCallback(
    (key: string) => (Platform.OS === "web" && webPhotoBlobs[key] ? webPhotoBlobs[key] : mediaObjectUrl(key)),
    [webPhotoBlobs],
  );

  const photoUrls = useMemo(() => activePhotoKeys.map(photoUriFor), [activePhotoKeys, photoUriFor]);
  const notesSplit = useMemo(() => splitClientNotes(ticket?.notes), [ticket?.notes]);
  const imageKey = ticket ? equipmentImageKey(ticket) : null;
  const hasCoords =
    typeof ticket?.latitude === "number" &&
    typeof ticket?.longitude === "number" &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude);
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
      setMessage("Información adjuntada al pedido");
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
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const photos = await pickPhotos(remaining);
      if (!photos.length) return;
      const uploaded: string[] = [];
      for (const photo of photos) {
        const key = await uploadTicketRequestPhoto(token, ticket.id, photo.file, photo.contentType);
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
          <Text style={styles.countdownTitle}>Tiempo para adjuntar al pedido</Text>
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
                <Text style={styles.blockTitle}>Adjuntar detalle o insumo</Text>
                <TextInput
                  value={notesDraft}
                  onChangeText={(value) => {
                    setNotesDraft(value);
                    markDirty(true);
                  }}
                  style={[styles.input, styles.multiline]}
                  multiline
                  placeholder="Agrega detalles adicionales o insumos requeridos"
                  placeholderTextColor={stitch.secondary}
                />
                {ticket.type !== "preventive" ? (
                  <>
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
                  </>
                ) : null}
              </View>
            ) : (
              <View style={styles.explain}>
                <Text style={styles.blockTitle}>Qué sucede</Text>
                <Text style={styles.explainText}>
                  {notesSplit.body || "Sin descripción adicional."}
                </Text>
              </View>
            )}

            {!editing && (notesSplit.clientDay || notesSplit.clientTime) ? (
              <View style={styles.clientSchedule}>
                <Text style={styles.blockTitle}>Fecha</Text>
                {notesSplit.clientDay ? (
                  <Text style={styles.clientScheduleRow}>
                    <Text style={styles.clientScheduleLabel}>Día (tu preferencia): </Text>
                    {notesSplit.clientDay}
                  </Text>
                ) : null}
                {notesSplit.clientTime ? (
                  <Text style={styles.clientScheduleRow}>
                    <Text style={styles.clientScheduleLabel}>Hora (tu preferencia): </Text>
                    {notesSplit.clientTime}
                  </Text>
                ) : null}
              </View>
            ) : null}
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

          {hasCoords && ticket.visit_status !== "en_route" ? (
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

          {editing ? (
            <Card style={styles.block}>
              <Text style={styles.blockTitle}>Fotos del pedido</Text>
              <View style={styles.photos}>
                {photosDraft.map((key) => (
                  <View key={key} style={styles.photoWrap}>
                    <Image source={{ uri: photoUriFor(key), headers: mediaHeaders }} style={styles.photo} />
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
              <PhotoEvidence urls={photoUrls} title="Fotos del pedido" headers={mediaHeaders} />
            </Card>
          ) : null}

          <Card style={styles.block}>
            <TicketRequestStatusTimes ticket={ticket} events={events} animatedRail />
          </Card>

          {ticket.delivery_photo_key ? (
            <Card style={styles.block}>
              <PhotoEvidence
                urls={[photoUriFor(ticket.delivery_photo_key)]}
                title="Foto de entrega"
                headers={mediaHeaders}
              />
            </Card>
          ) : null}

          {canEdit && !editing ? (
            <PrimaryButton title="Adjuntar al pedido" icon="add-circle-outline" onPress={startEditing} />
          ) : null}

          {editing ? (
            <View style={styles.actions}>
              <PrimaryButton
                title={busy ? "Guardando…" : "Adjuntar al pedido"}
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
  liveHint: { ...type.labelSm, color: stitch.secondary },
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
  block: { gap: space.sm, marginBottom: space.md },
  blockTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  priorityUrgent: { ...type.labelSm, color: stitch.primary, fontWeight: "700" },
  priorityNormal: { ...type.labelSm, color: stitch.secondary, fontWeight: "600" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  meta: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  explain: { gap: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: stitch.outlineVariant },
  explainText: { ...type.bodyMd, color: stitch.onSurface },
  clientSchedule: {
    gap: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: stitch.outlineVariant,
  },
  clientScheduleRow: { ...type.bodyMd, color: stitch.onSurface },
  clientScheduleLabel: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  mapWrap: {
    height: 220,
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  map: { flex: 1 },
  mapAddress: { ...type.labelSm, color: stitch.secondary },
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
