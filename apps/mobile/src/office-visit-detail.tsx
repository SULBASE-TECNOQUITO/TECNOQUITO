import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  loadTicketReport,
  type Ticket,
  type TicketEvent,
  type VisitReport,
} from "./api";
import { Badge, Card, Screen } from "./chrome";
import { ensureReportPdf } from "./ensure-report-pdf";
import { OpenReportPdfButton } from "./open-report-pdf-button";
import { ProtectedPhotoEvidence } from "./protected-photo-evidence";
import { readToken } from "./session";
import { VisitTimeline } from "./visit-timeline";
import { TICKET_TYPE_LABEL, space, stitch, type } from "./theme";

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

export function OfficeVisitDetail({
  ticketId,
  backLabel,
  onBack,
}: {
  ticketId: string;
  backLabel: string;
  onBack: () => void;
}) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [report, setReport] = useState<VisitReport | null>(null);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [photoToken, setPhotoToken] = useState<string | null>(null);
  const [hasPdf, setHasPdf] = useState(false);
  const [error, setError] = useState("");
  const [pdfNote, setPdfNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    setTicket(null);
    setReport(null);
    setEvents([]);
    setPhotoToken(null);
    setHasPdf(false);
    setError("");
    setPdfNote("");

    void (async () => {
      const token = await readToken();
      if (!token || !ticketId || cancelled) return;
      try {
        const data = await loadTicketReport(token, ticketId);
        if (cancelled) return;
        setTicket(data.ticket);
        setReport(data.report);
        setEvents(data.events ?? []);

        setPhotoToken(token);

        if (data.report?.status === "submitted") {
          let pdfKey = data.report.output_docx_key || null;
          if (!pdfKey?.endsWith(".pdf")) {
            if (!cancelled) setPdfNote("Generando PDF…");
            try {
              pdfKey = await ensureReportPdf(token, ticketId);
              if (!cancelled) setPdfNote("");
            } catch {
              if (!cancelled) setPdfNote("No se pudo generar el PDF");
              pdfKey = null;
            }
          }
          if (!cancelled) setHasPdf(Boolean(pdfKey?.endsWith(".pdf")));
        }
        if (!cancelled) setError("");
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudo cargar la visita");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ticketId]);

  const completed = ticket?.visit_status === "completed" || report?.status === "submitted";
  const clientNotes = splitClientNotes(ticket?.notes);

  return (
    <Screen>
      <Pressable onPress={onBack} style={styles.backRow}>
        <Text style={styles.back}>{backLabel}</Text>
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

      <VisitTimeline events={events} createdAt={ticket?.created_at} />

      {ticket ? (
        <Card style={styles.requestCard}>
          <Text style={styles.sectionTitle}>Solicitud del cliente</Text>
          <View style={styles.requestSection}>
            <Text style={styles.fieldLabel}>Qué sucede</Text>
            <Text style={styles.fieldValue}>
              {clientNotes.body || "Sin descripción adicional."}
            </Text>
          </View>
          {clientNotes.clientDay || clientNotes.clientTime ? (
            <View style={styles.requestSection}>
              <Text style={styles.fieldLabel}>Fecha</Text>
              {clientNotes.clientDay ? (
                <Text style={styles.fieldValue}>
                  <Text style={styles.fieldInlineLabel}>Día (cliente): </Text>
                  {clientNotes.clientDay}
                </Text>
              ) : null}
              {clientNotes.clientTime ? (
                <Text style={styles.fieldValue}>
                  <Text style={styles.fieldInlineLabel}>Hora (cliente): </Text>
                  {clientNotes.clientTime}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Card>
      ) : null}

      <ProtectedPhotoEvidence token={photoToken} photoKeys={ticket?.request_photos_json} title="Fotos del Problema" />

      <ProtectedPhotoEvidence token={photoToken} photoKeys={report?.photos_json} title="Fotos de la Visita" />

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
  requestCard: { gap: space.sm, marginTop: space.xs, marginBottom: space.sm },
  sectionTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  requestSection: {
    gap: 4,
    paddingTop: space.xs,
    borderTopWidth: 1,
    borderTopColor: stitch.outlineVariant,
  },
  fieldLabel: { ...type.labelSm, color: stitch.secondary, fontWeight: "700" },
  fieldInlineLabel: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  fieldValue: { ...type.bodyMd, color: stitch.onSurface },
});
