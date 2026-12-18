import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  loadTicketReport,
  type Ticket,
  type TicketEvent,
  type VisitReport,
} from "../../../../../../../src/api";
import { Badge, Screen } from "../../../../../../../src/chrome";
import { OpenReportPdfButton } from "../../../../../../../src/open-report-pdf-button";
import { ProtectedPhotoEvidence } from "../../../../../../../src/protected-photo-evidence";
import { readToken } from "../../../../../../../src/session";
import { VisitTimeline } from "../../../../../../../src/visit-timeline";
import { TICKET_TYPE_LABEL, stitch, type } from "../../../../../../../src/theme";

export default function ClientVisitaDetalle() {
  const { id, equipmentId, ticketId } = useLocalSearchParams<{
    id: string;
    equipmentId: string;
    ticketId: string;
  }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [report, setReport] = useState<VisitReport | null>(null);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [photoToken, setPhotoToken] = useState<string | null>(null);
  const [hasPdf, setHasPdf] = useState(false);
  const [error, setError] = useState("");
  const [pdfNote, setPdfNote] = useState("");

  useEffect(() => {
    setPhotoToken(null);
    setHasPdf(false);
    void (async () => {
      const token = await readToken();
      if (!token || !ticketId) return;
      try {
        const data = await loadTicketReport(token, ticketId);
        setTicket(data.ticket);
        setReport(data.report);
        setEvents(data.events ?? []);

        setPhotoToken(token);

        if (data.report?.status === "submitted") {
          const hasReportPdf = Boolean(data.report.output_docx_key?.endsWith(".pdf"));
          setHasPdf(hasReportPdf);
          setPdfNote(hasReportPdf ? "" : "El PDF de este informe está pendiente de generación.");
        }
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar la visita");
      }
    })();
  }, [ticketId]);

  const completed = ticket?.visit_status === "completed" || report?.status === "submitted";

  return (
    <Screen>
      <Pressable
        onPress={() => {
          if (router.canGoBack()) router.back();
          else {
            router.replace(
              `/client/sedes/${encodeURIComponent(String(id))}/impresora/${encodeURIComponent(String(equipmentId))}`,
            );
          }
        }}
        style={styles.backRow}
      >
        <Text style={styles.back}>← Historial</Text>
      </Pressable>

      <View style={styles.header}>
        <Text style={styles.title}>{ticket?.number || "Visita"}</Text>
        <Badge text={completed ? "Completado" : "En curso"} tone={completed ? "ok" : "warn"} />
      </View>
      <Text style={styles.meta}>
        {ticket ? TICKET_TYPE_LABEL[ticket.type] || ticket.type : ""}
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {pdfNote ? <Text style={styles.meta}>{pdfNote}</Text> : null}

      <VisitTimeline events={events} />
      <ProtectedPhotoEvidence token={photoToken} photoKeys={report?.photos_json} />

      {hasPdf && ticketId ? <OpenReportPdfButton key={ticketId} ticketId={ticketId} /> : null}

      {!hasPdf && ticket && !report ? (
        <Text style={styles.meta}>Visita en curso: aún no hay informe PDF.</Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 2 },
  back: { ...type.labelMd, color: stitch.secondary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { ...type.headlineLg, color: stitch.onSurface, flex: 1 },
  meta: { ...type.labelMd, color: stitch.secondary, marginBottom: 8 },
  error: { ...type.bodyMd, color: stitch.error },
});
