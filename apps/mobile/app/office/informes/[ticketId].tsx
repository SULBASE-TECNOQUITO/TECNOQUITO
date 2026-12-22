import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  loadTicketReport,
  type Ticket,
  type TicketEvent,
  type VisitReport,
} from "../../../src/api";
import { Badge, Screen } from "../../../src/chrome";
import { ensureReportPdf } from "../../../src/ensure-report-pdf";
import { OpenReportPdfButton } from "../../../src/open-report-pdf-button";
import { ProtectedPhotoEvidence } from "../../../src/protected-photo-evidence";
import { readToken } from "../../../src/session";
import { VisitTimeline } from "../../../src/visit-timeline";
import { stitch, type } from "../../../src/theme";

export default function InformeDetalle() {
  const { ticketId } = useLocalSearchParams<{ ticketId: string }>();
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
        if (!data.report || data.report.status !== "submitted") {
          setError("Este ticket aún no tiene un informe enviado");
          setTicket(data.ticket);
          setEvents(data.events ?? []);
          return;
        }
        setTicket(data.ticket);
        setReport(data.report);
        setEvents(data.events ?? []);

        setPhotoToken(token);

        let pdfKey = data.report.output_docx_key || null;
        if (!pdfKey?.endsWith(".pdf")) {
          setPdfNote("Generando PDF…");
          try {
            pdfKey = await ensureReportPdf(token, ticketId);
            setPdfNote("");
          } catch {
            setPdfNote("No se pudo generar el PDF");
            pdfKey = null;
          }
        }

        setHasPdf(Boolean(pdfKey?.endsWith(".pdf")));
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar el informe");
      }
    })();
  }, [ticketId]);

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.backRow}>
        <Text style={styles.back}>← Informes</Text>
      </Pressable>

      <View style={styles.header}>
        <Text style={styles.title}>{ticket?.number || "Informe"}</Text>
        <Badge text="Completado" tone="ok" />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {pdfNote ? <Text style={styles.meta}>{pdfNote}</Text> : null}
      {!report && !error ? <Text style={styles.meta}>Cargando…</Text> : null}

      <VisitTimeline events={events} />
      {report?.payment_proof_key ? (
        <View style={{ gap: 6, marginBottom: 12 }}>
          <Text style={styles.meta}>Comprobante de pago</Text>
          <ProtectedPhotoEvidence token={photoToken} photoKeys={JSON.stringify([report.payment_proof_key])} />
        </View>
      ) : null}
      <ProtectedPhotoEvidence token={photoToken} photoKeys={report?.photos_json} />
      {hasPdf && ticketId ? <OpenReportPdfButton key={ticketId} ticketId={ticketId} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 2 },
  back: { ...type.labelMd, color: stitch.secondary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 4,
  },
  title: { ...type.headlineLg, color: stitch.onSurface, flex: 1 },
  error: { ...type.bodyMd, color: stitch.error },
  meta: { ...type.labelMd, color: stitch.secondary, marginBottom: 8 },
});
