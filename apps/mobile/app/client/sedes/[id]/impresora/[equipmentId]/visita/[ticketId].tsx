import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  fetchMediaBlob,
  loadTicketReport,
  type Ticket,
  type TicketEvent,
  type VisitReport,
} from "../../../../../../../src/api";
import { Badge, Screen } from "../../../../../../../src/chrome";
import { ensureReportPdf } from "../../../../../../../src/ensure-report-pdf";
import { PdfViewer } from "../../../../../../../src/pdf-viewer";
import { PhotoEvidence } from "../../../../../../../src/photo-carousel";
import { readToken } from "../../../../../../../src/session";
import { VisitTimeline } from "../../../../../../../src/visit-timeline";
import { TICKET_TYPE_LABEL, stitch, type } from "../../../../../../../src/theme";

function parseJsonArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export default function ClientVisitaDetalle() {
  const { id, equipmentId, ticketId } = useLocalSearchParams<{
    id: string;
    equipmentId: string;
    ticketId: string;
  }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [report, setReport] = useState<VisitReport | null>(null);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pdfNote, setPdfNote] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token || !ticketId) return;
      try {
        const data = await loadTicketReport(token, ticketId);
        setTicket(data.ticket);
        setReport(data.report);
        setEvents(data.events ?? []);

        if (data.report?.photos_json) {
          const keys = parseJsonArray(data.report.photos_json);
          const blobs = await Promise.all(
            keys.map(async (key) => {
              try {
                const blob = await fetchMediaBlob(token, key);
                return URL.createObjectURL(blob);
              } catch {
                return null;
              }
            }),
          );
          setPhotoUrls(blobs.filter(Boolean) as string[]);
        }

        if (data.report?.status === "submitted") {
          let pdfKey = data.report.output_docx_key || null;
          if (!pdfKey?.endsWith(".pdf") && Platform.OS === "web") {
            setPdfNote("Generando PDF…");
            try {
              pdfKey = await ensureReportPdf(token, ticketId);
              setPdfNote("");
            } catch {
              setPdfNote("No se pudo generar el PDF");
              pdfKey = null;
            }
          }
          if (pdfKey) {
            try {
              const blob = await fetchMediaBlob(token, pdfKey);
              setPdfUrl(URL.createObjectURL(blob));
            } catch {
              setPdfUrl(null);
            }
          }
        }
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar la visita");
      }
    })();
  }, [ticketId]);

  useEffect(() => {
    return () => {
      for (const url of photoUrls) {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      }
    };
  }, [photoUrls]);

  useEffect(() => {
    return () => {
      if (pdfUrl?.startsWith("blob:")) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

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
      <PhotoEvidence urls={photoUrls} />

      {pdfUrl ? (
        <PdfViewer url={pdfUrl} fileName={`${ticket?.number || "informe"}-servicio.pdf`} />
      ) : null}

      {!pdfUrl && ticket && !report ? (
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
