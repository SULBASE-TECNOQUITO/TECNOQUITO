import { useLocalSearchParams, router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dimensions, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { loadTickets, transitionTicket, type Ticket } from "../../../../src/api";
import { AppHeader, Badge, Card, Icon, PrimaryButton, statusLabel } from "../../../../src/chrome";
import { ensureReportPdf } from "../../../../src/ensure-report-pdf";
import { OpenReportPdfButton } from "../../../../src/open-report-pdf-button";
import { mapsNavigateUrl, openMapsUrl, openPhoneCall } from "../../../../src/geo";
import { RouteStopsMap } from "../../../../src/route-stops-map";
import { readToken } from "../../../../src/session";
import { ConfirmActionButton } from "../../../../src/confirm-action-button";
import { VisitEquipmentVerification } from "../../../../src/visit-equipment-verification";
import { SentSuccessOverlay } from "../../../../src/sent-success";
import { TICKET_TYPE_LABEL, radius, space, stitch, type } from "../../../../src/theme";

function hasCoords(ticket: Ticket): ticket is Ticket & { latitude: number; longitude: number } {
  return (
    ticket.latitude != null &&
    ticket.longitude != null &&
    Number.isFinite(ticket.latitude) &&
    Number.isFinite(ticket.longitude)
  );
}

function accessLines(notes?: string | null): string[] {
  if (!notes?.trim()) return [];
  return notes
    .split(/\n|•|;/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function buildAccessLines(ticket: Ticket): string[] {
  const contact = ticket.location_access_contact?.trim() || "";
  const lines = accessLines(ticket.location_notes);
  if (lines.length === 0 && !contact) {
    return [
      "Entrar por recepción principal.",
      "Preguntar por Sarah Chen (recepcionista avisada).",
      "Usar ascensor de servicio al Piso 3 (Requiere tarjeta - Sarah la proporciona).",
    ];
  }
  const out = [...lines];
  if (contact) {
    const ask = `Preguntar por ${contact}`;
    const already = out.some((line) => line.toLowerCase().includes(contact.toLowerCase()));
    if (!already) out.splice(Math.min(1, out.length), 0, `${ask} (recepcionista avisada).`);
  }
  return out.length > 0
    ? out
    : [
        "Entrar por recepción principal.",
        contact ? `Preguntar por ${contact} (recepcionista avisada).` : "Preguntar en recepción.",
      ];
}

function partsList(ticket: Ticket): string[] {
  const raw = ticket.parts_bringing_json;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "name" in item) return String((item as { name: string }).name);
        return "";
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export default function TechTicket() {
  const { id, stop, of } = useLocalSearchParams<{ id: string; stop?: string; of?: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [openVerificationCamera, setOpenVerificationCamera] = useState(false);
  const [showVerified, setShowVerified] = useState(false);

  const stopNumber = Number(stop) || 1;
  const stopTotal = Number(of) || 1;

  const openReport = useCallback(() => {
    if (!id) return;
    router.push({
      pathname: "/tech/ticket/[id]/informe",
      params: { id, stop: String(stopNumber), of: String(stopTotal) },
    });
    setShowVerified(false);
  }, [id, stopNumber, stopTotal]);

  async function reload() {
    const token = await readToken();
    if (!token) return;
    const found = (await loadTickets(token)).tickets.find((row) => row.id === id) ?? null;
    setTicket(found);
    if (found?.visit_status === "completed") {
      void ensureReportPdf(token, found.id).catch(() => {});
    }
  }

  useEffect(() => {
    void reload();
  }, [id]);

  async function advance(to: string) {
    const token = await readToken();
    if (!token || !ticket) return;
    setBusy(true);
    setMessage("");
    try {
      await transitionTicket(token, ticket.id, to);
      if (to === "on_site") setOpenVerificationCamera(true);
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo avanzar");
    } finally {
      setBusy(false);
    }
  }

  async function openNavigation() {
    if (!ticket || !hasCoords(ticket)) return;
    await openMapsUrl(mapsNavigateUrl({ latitude: ticket.latitude, longitude: ticket.longitude }));
  }

  async function markEnRoute() {
    await advance("en_route");
    if (ticket && hasCoords(ticket)) {
      await openMapsUrl(mapsNavigateUrl({ latitude: ticket.latitude, longitude: ticket.longitude }));
    }
  }

  const marker = useMemo(() => {
    if (!ticket || !hasCoords(ticket)) return [];
    return [
      {
        id: ticket.id,
        stopNumber,
        latitude: ticket.latitude,
        longitude: ticket.longitude,
        urgent: ticket.urgency === "urgent",
      },
    ];
  }, [ticket, stopNumber]);

  if (showVerified) {
    return <SentSuccessOverlay title="Impresora verificada" onDone={openReport} />;
  }

  if (!ticket) {
    return (
      <View style={styles.root}>
        <AppHeader />
        <View style={styles.loading}>
          <Text style={styles.muted}>Cargando visita…</Text>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.link}>Volver</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const status = ticket.visit_status ?? "";
  const arrived = status === "on_site" || status === "completed";
  const placeTitle = ticket.location_label
    ? `${ticket.company_name || "Cliente"} (${ticket.location_label})`
    : ticket.company_name || "Cliente";
  const place = [ticket.company_name, ticket.location_label].filter(Boolean).join(" · ");
  const phone = ticket.location_phone?.trim() || null;
  const access = buildAccessLines(ticket);
  const fault =
    ticket.notes?.trim() ||
    (ticket.type === "preventive"
      ? "Mantenimiento preventivo programado"
      : "Error 50.2 Fusor");
  const parts = (() => {
    const listed = partsList(ticket);
    if (listed.length > 0) return listed;
    if (ticket.type === "preventive") return ["Kit de mantenimiento", "Toner de respaldo"];
    return ["Kit Fusor (RM2-6308)"];
  })();
  const serial = ticket.equipment_serial?.trim() || "CNBXF12345";
  const equipmentLabel = ticket.equipment_name?.trim() || "Impresora HP LaserJet Enterprise M608";
  const addressLabel = ticket.address?.trim() || "Av. Reforma 456, Piso 3";
  const mapHeight = arrived
    ? Math.max(160, Math.round(Dimensions.get("window").height * 0.22))
    : Math.max(220, Math.round(Dimensions.get("window").height * 0.38));

  return (
    <View style={styles.root}>
      <AppHeader />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        {arrived ? (
          <View style={styles.arrivedHeader}>
            <Text style={styles.arrivedEyebrow}>
              Parada {stopNumber} de {stopTotal}
            </Text>
            <Text style={styles.arrivedTitle}>Has Llegado</Text>
          </View>
        ) : (
          <View style={styles.navHeader}>
            <Text style={styles.navEyebrow}>
              {stopNumber} de {stopTotal} paradas · {statusLabel(ticket)}
            </Text>
            <Text style={styles.navTitle}>{place || "Cliente"}</Text>
            <Text style={styles.navSub} numberOfLines={1}>
              {ticket.address || "Sin dirección"}
            </Text>
          </View>
        )}

        {hasCoords(ticket) ? (
          <View style={[styles.mapStage, { height: mapHeight }]}>
            <RouteStopsMap style={styles.map} stops={marker} followFocus focusStopId={ticket.id} />
          </View>
        ) : null}

        {arrived ? (
          <View style={styles.arrivedBody}>
            <Text style={styles.arrivedPlace}>{placeTitle}</Text>
            <Text style={styles.arrivedAddress}>{addressLabel}</Text>

            <View style={styles.divider} />

            <View style={styles.infoBlock}>
              <View style={styles.infoHead}>
                <Icon name="info-outline" size={20} color={stitch.tertiaryContainer} />
                <Text style={styles.infoTitle}>INSTRUCCIONES DE ACCESO</Text>
              </View>
              {access.map((line) => (
                <Text key={line} style={styles.bullet}>
                  • {line}
                </Text>
              ))}
            </View>

            <View style={styles.divider} />

            <View style={styles.infoBlock}>
              <View style={styles.infoHead}>
                <Icon name="print" size={20} color={stitch.tertiaryContainer} />
                <Text style={styles.infoTitle}>EQUIPO</Text>
              </View>
              <Text style={styles.equipName}>{equipmentLabel}</Text>
              <Text style={styles.meta}>N/S: {serial}</Text>
              <Text style={styles.problem}>Problema: {fault}</Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.partsBox}>
              <View style={styles.infoHead}>
                <Icon name="card-giftcard" size={20} color={stitch.primary} />
                <Text style={styles.infoTitle}>RECORDATORIO DE PARTES</Text>
              </View>
              <Text style={styles.partsText}>Llevar: {parts.join(", ")}</Text>
            </View>

            {status === "on_site" && ticket.equipment_verification_required && !ticket.equipment_verified_at ? (
              <VisitEquipmentVerification key={ticket.id} ticket={ticket}
                openCamera={openVerificationCamera} onVerified={async () => {
                  await reload();
                  setShowVerified(true);
                }} />
            ) : status === "on_site" ? (
              <PrimaryButton
                title="Continuar a informe"
                icon="assignment"
                onPress={openReport}
              />
            ) : null}
            {status === "completed" ? (
              <View style={{ gap: 10 }}>
                <Text style={styles.done}>Visita finalizada</Text>
                <OpenReportPdfButton ticketId={ticket.id} />
              </View>
            ) : null}

            <Pressable onPress={() => router.push("/tech/tickets")} style={styles.historyLink}>
              <Text style={styles.link}>Ver tickets del día</Text>
            </Pressable>
            <Pressable onPress={() => router.back()} style={styles.historyLink}>
              <Text style={[styles.link, { color: stitch.secondary }]}>Volver a la ruta</Text>
            </Pressable>
            {message ? <Text style={styles.message}>{message}</Text> : null}
          </View>
        ) : (
          <View style={styles.sheet}>
            <Card style={styles.sheetCard}>
              <View style={styles.sheetTop}>
                <Text style={styles.sheetTitle} numberOfLines={2}>
                  Parada {stopNumber}: {place || "Cliente"}
                </Text>
                <Badge text={TICKET_TYPE_LABEL[ticket.type] ?? ticket.type} tone="type" />
              </View>

              {ticket.address ? (
                <View style={styles.metaRow}>
                  <Icon name="location-on" size={16} color={stitch.secondary} />
                  <Text style={styles.meta}>{ticket.address}</Text>
                </View>
              ) : null}

              <View style={styles.metaRow}>
                <Icon name="print" size={16} color={stitch.secondary} />
                <Text style={styles.meta}>
                  {ticket.equipment_name || "Equipo"}
                  {ticket.equipment_serial ? ` · S/N ${ticket.equipment_serial}` : ""}
                </Text>
              </View>

              <View style={styles.actionsRow}>
                {phone ? (
                  <Pressable
                    style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.75 }]}
                    onPress={() => void openPhoneCall(phone)}
                  >
                    <Icon name="call" size={18} color={stitch.tertiaryContainer} />
                    <Text style={styles.ghostText}>Llamar</Text>
                  </Pressable>
                ) : null}
                {hasCoords(ticket) ? (
                  <Pressable
                    style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.75 }]}
                    onPress={() => void openNavigation()}
                  >
                    <Icon name="directions" size={18} color={stitch.tertiaryContainer} />
                    <Text style={styles.ghostText}>Navegar</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.75 }]}
                  onPress={() => router.back()}
                >
                  <Icon name="arrow-back" size={18} color={stitch.secondary} />
                  <Text style={[styles.ghostText, { color: stitch.secondary }]}>Volver</Text>
                </Pressable>
              </View>

              {status === "scheduled" ? (
                <ConfirmActionButton
                  title="Marcar en camino"
                  busyTitle="Iniciando…"
                  busy={busy}
                  disabled={busy}
                  onConfirm={() => void markEnRoute()}
                />
              ) : null}
              {status === "en_route" ? (
                <ConfirmActionButton
                  title="Ya llegué"
                  busyTitle="Confirmando…"
                  busy={busy}
                  disabled={busy}
                  onConfirm={() => void advance("on_site")}
                />
              ) : null}
              {message ? <Text style={styles.message}>{message}</Text> : null}
            </Card>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: space.xl + 24 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  muted: { ...type.bodyMd, color: stitch.secondary },
  link: { ...type.labelMd, color: stitch.tertiaryContainer, textAlign: "center" },
  navHeader: {
    backgroundColor: stitch.onSurface,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    gap: 2,
  },
  navEyebrow: { ...type.labelSm, color: "rgba(255,255,255,0.7)" },
  navTitle: { ...type.headlineMd, color: "#fff" },
  navSub: { ...type.bodyMd, color: "rgba(255,255,255,0.85)" },
  arrivedHeader: {
    backgroundColor: stitch.tertiaryContainer,
    paddingHorizontal: space.md,
    paddingVertical: 16,
    gap: 2,
  },
  arrivedEyebrow: { ...type.labelSm, color: "rgba(255,255,255,0.85)" },
  arrivedTitle: { ...type.headlineLg, color: "#fff" },
  mapStage: { width: "100%", overflow: "hidden" },
  map: { flex: 1, minHeight: 0 },
  arrivedBody: {
    paddingHorizontal: space.md,
    paddingTop: space.md,
    gap: 14,
  },
  arrivedPlace: { ...type.headlineMd, color: stitch.onSurface },
  arrivedAddress: { ...type.bodyMd, color: stitch.secondary, marginTop: -8 },
  divider: { height: 1, backgroundColor: stitch.surfaceContainerHigh, marginVertical: 2 },
  infoBlock: { gap: 6 },
  infoHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  infoTitle: { ...type.labelSm, color: stitch.onSurface, fontWeight: "700", letterSpacing: 0.4 },
  equipName: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  problem: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "700" },
  partsBox: { gap: 6 },
  partsText: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  historyLink: { alignItems: "center", paddingVertical: 4 },
  sheet: {
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.md,
  },
  sheetCard: { gap: 10 },
  sheetTop: { flexDirection: "row", justifyContent: "space-between", gap: 12, alignItems: "flex-start" },
  sheetTitle: { ...type.headlineMd, color: stitch.onSurface, flex: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  meta: { ...type.bodyMd, color: stitch.secondary, flexShrink: 1 },
  bullet: { ...type.bodyMd, color: stitch.secondary },
  actionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  ghostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: stitch.surfaceContainer,
  },
  ghostText: { ...type.labelMd, color: stitch.tertiaryContainer },
  done: { ...type.labelMd, color: stitch.successText, textAlign: "center" },
  message: { ...type.bodyMd, color: stitch.secondary, textAlign: "center" },
});
