import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { loadVisitReports, type VisitReportListItem } from "../../../src/api";
import { Badge, Card, EmptyBanner, Icon, OutlineButton, Screen } from "../../../src/chrome";
import { ensureReportPdf } from "../../../src/ensure-report-pdf";
import { readToken } from "../../../src/session";
import { radius, space, stitch, type } from "../../../src/theme";

function formatWhen(raw?: string | null) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function hasPdf(row: VisitReportListItem) {
  return Boolean(row.output_docx_key?.endsWith(".pdf"));
}

export default function InformesEnviados() {
  const [reports, setReports] = useState<VisitReportListItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [backfillMsg, setBackfillMsg] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    setLoading(true);
    try {
      const data = await loadVisitReports(token);
      setReports(data.reports);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron cargar los informes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const missingPdf = useMemo(() => reports.filter((r) => !hasPdf(r)), [reports]);

  async function generateMissingPdfs() {
    if (Platform.OS !== "web" || backfillBusy) return;
    const token = await readToken();
    if (!token) return;
    setBackfillBusy(true);
    setBackfillMsg("");
    let ok = 0;
    let fail = 0;
    try {
      for (let i = 0; i < missingPdf.length; i += 1) {
        const row = missingPdf[i]!;
        setBackfillMsg(`Generando PDF ${i + 1}/${missingPdf.length}: ${row.ticket_number}`);
        try {
          await ensureReportPdf(token, row.ticket_id);
          ok += 1;
        } catch {
          fail += 1;
        }
      }
      setBackfillMsg(
        fail
          ? `Listo: ${ok} PDF(s). Fallaron ${fail}.`
          : `Listo: ${ok} PDF(s) generados con jsPDF.`,
      );
      await reload();
    } finally {
      setBackfillBusy(false);
    }
  }

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.backRow}>
        <Text style={styles.back}>← Volver</Text>
      </Pressable>
      <Text style={styles.title}>INFORMES</Text>
      <Text style={styles.sub}>Fichas de servicio finalizadas por los técnicos.</Text>

      {missingPdf.length > 0 && Platform.OS === "web" ? (
        <View style={styles.backfill}>
          <OutlineButton
            title={
              backfillBusy
                ? "Generando PDFs…"
                : `Generar PDFs faltantes (${missingPdf.length})`
            }
            onPress={() => void generateMissingPdfs()}
          />
          {backfillMsg ? <Text style={styles.meta}>{backfillMsg}</Text> : null}
        </View>
      ) : null}

      {loading ? <Text style={styles.meta}>Cargando…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !error && reports.length === 0 ? (
        <EmptyBanner message="Aún no hay informes enviados" icon="description" />
      ) : null}

      {reports.map((row) => (
        <Pressable
          key={row.ticket_id}
          onPress={() => router.push(`/office/informes/${row.ticket_id}`)}
          style={({ pressed }) => pressed && { opacity: 0.92 }}
        >
          <Card style={styles.card}>
            <View style={styles.top}>
              <Text style={styles.ticket}>{row.ticket_number}</Text>
              <View style={styles.topRight}>
                <Badge text="Completado" tone="ok" />
                <Text style={styles.when}>{formatWhen(row.left_at || row.updated_at)}</Text>
              </View>
            </View>
            <Text style={styles.company} numberOfLines={1}>
              {row.company_name} · {row.location_label}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {row.equipment_name}
              {row.equipment_serial ? ` · N/S ${row.equipment_serial}` : ""}
            </Text>
            {(row.result || "").trim() ? (
              <Text style={styles.summary} numberOfLines={2}>
                {row.result}
              </Text>
            ) : null}
            <View style={styles.footer}>
              <View style={styles.metaRow}>
                <Icon name="engineering" size={16} color={stitch.secondary} />
                <Text style={styles.meta}>{row.technician_name || "Sin técnico"}</Text>
              </View>
              <Text style={hasPdf(row) ? styles.pdfOk : styles.pdfMissing}>
                {hasPdf(row) ? "PDF" : "Sin PDF"}
              </Text>
              <Icon name="chevron-right" size={22} color={stitch.secondary} />
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 2 },
  back: { ...type.labelMd, color: stitch.secondary },
  title: { ...type.headlineLg, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginTop: -4, marginBottom: space.sm },
  backfill: { gap: 8, marginBottom: space.sm },
  card: { gap: 6, borderRadius: radius.lg },
  top: { flexDirection: "row", justifyContent: "space-between", gap: 12, alignItems: "flex-start" },
  topRight: { alignItems: "flex-end", gap: 4 },
  ticket: { ...type.labelMd, fontWeight: "700", color: stitch.primary },
  when: { ...type.labelSm, color: stitch.secondary },
  company: { ...type.bodyMd, fontWeight: "600", color: stitch.onSurface },
  summary: { ...type.bodyMd, color: stitch.onSurface },
  meta: { ...type.labelMd, color: stitch.secondary },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  footer: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  pdfOk: { ...type.labelSm, color: stitch.successText, fontWeight: "700" },
  pdfMissing: { ...type.labelSm, color: stitch.secondary, fontWeight: "700" },
  error: { ...type.bodyMd, color: stitch.error },
});
