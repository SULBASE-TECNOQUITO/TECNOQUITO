import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  fetchMediaBlob,
  loadTicketReport,
  type Ticket,
  type TicketEvent,
  type VisitReport,
} from "../../../src/api";
import { Badge, Screen } from "../../../src/chrome";
import { ensureReportPdf } from "../../../src/ensure-report-pdf";
import { PdfViewer } from "../../../src/pdf-viewer";
import { PhotoEvidence } from "../../../src/photo-carousel";
import { readToken } from "../../../src/session";
import { VisitTimeline } from "../../../src/visit-timeline";
import { stitch, type } from "../../../src/theme";

function parseJsonArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export default function InformeDetalle() {
  const { ticketId } = useLocalSearchParams<{ ticketId: string }>();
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
        if (!data.report || data.report.status !== "submitted") {
          setError("Este ticket aún no tiene un informe enviado");
          setTicket(data.ticket);
          setEvents(data.events ?? []);
          return;
        }
        setTicket(data.ticket);
        setReport(data.report);
        setEvents(data.events ?? []);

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
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar el informe");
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
      <PhotoEvidence urls={photoUrls} />
      {pdfUrl ? (
        <PdfViewer url={pdfUrl} fileName={`${ticket?.number || "informe"}-servicio.pdf`} />
      ) : null}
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
