import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  loadEquipmentHistory,
  type EquipmentHistoryEquipment,
  type EquipmentHistoryItem,
} from "../../../../../../../../src/api";
import { EmptyBanner, Screen } from "../../../../../../../../src/chrome";
import { readToken } from "../../../../../../../../src/session";
import { radius, space, stitch, type } from "../../../../../../../../src/theme";

function formatDate(raw?: string | null) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function isCompleted(row: EquipmentHistoryItem) {
  return row.visit_status === "completed" || row.report_status === "submitted";
}

export default function ImpresoraHistorial() {
  const { id, locationId, equipmentId } = useLocalSearchParams<{
    id: string;
    locationId: string;
    equipmentId: string;
  }>();
  const [equipment, setEquipment] = useState<EquipmentHistoryEquipment | null>(null);
  const [items, setItems] = useState<EquipmentHistoryItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !equipmentId) return;
    setLoading(true);
    try {
      const data = await loadEquipmentHistory(token, equipmentId);
      setEquipment(data.equipment);
      setItems(data.items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el historial");
    } finally {
      setLoading(false);
    }
  }, [equipmentId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const titleName = [equipment?.model_brand, equipment?.model_name].filter(Boolean).join(" ") || "Impresora";

  return (
    <Screen>
      <Pressable
        onPress={() => router.replace(`/office/clientes/${id}/sede/${locationId}`)}
        style={styles.backRow}
      >
        <Text style={styles.back}>← Impresoras</Text>
      </Pressable>

      <Text style={styles.title}>Historial</Text>
      <Text style={styles.sub}>
        {titleName}
        {equipment?.serial ? ` · Serie ${equipment.serial}` : ""}
      </Text>

      {loading ? <Text style={styles.meta}>Cargando…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !error && items.length === 0 ? (
        <EmptyBanner message="Sin visitas registradas para esta impresora" icon="history" />
      ) : null}

      {items.length > 0 ? (
        <View style={styles.tableWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View style={styles.table}>
              <View style={[styles.row, styles.head]}>
                <Text style={[styles.cell, styles.colFecha, styles.headText]}>Fecha</Text>
                <Text style={[styles.cell, styles.colTicket, styles.headText]}>Ticket</Text>
                <Text style={[styles.cell, styles.colEstado, styles.headText]}>Estado</Text>
              </View>
              {items.map((row, index) => {
                const done = isCompleted(row);
                return (
                  <Pressable
                    key={row.ticket_id}
                    onPress={() =>
                      router.push(
                        `/office/clientes/${id}/sede/${locationId}/impresora/${equipmentId}/visita/${row.ticket_id}`,
                      )
                    }
                    style={[styles.row, index % 2 === 1 && styles.rowAlt]}
                  >
                    <Text style={[styles.cell, styles.colFecha]} numberOfLines={1}>
                      {formatDate(row.left_at || row.arrived_at || row.updated_at || row.created_at)}
                    </Text>
                    <Text style={[styles.cell, styles.colTicket, styles.ticket]} numberOfLines={1}>
                      {row.ticket_number}
                    </Text>
                    <Text
                      style={[
                        styles.cell,
                        styles.colEstado,
                        done ? styles.estadoOk : styles.estadoCurso,
                      ]}
                      numberOfLines={1}
                    >
                      {done ? "Completado" : "En curso"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 2 },
  back: { ...type.labelMd, color: stitch.secondary },
  title: { ...type.headlineLg, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginTop: -4, marginBottom: space.sm },
  meta: { ...type.labelMd, color: stitch.secondary },
  error: { ...type.bodyMd, color: stitch.error },
  tableWrap: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  table: { minWidth: "100%" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: stitch.outlineVariant,
    paddingVertical: 8,
    paddingHorizontal: 10,
    minHeight: 36,
  },
  rowAlt: { backgroundColor: stitch.surfaceContainerLowest },
  head: {
    backgroundColor: stitch.surfaceContainer,
    borderBottomWidth: 1,
    borderBottomColor: stitch.outlineVariant,
    paddingVertical: 7,
  },
  cell: {
    ...type.labelMd,
    fontSize: 13,
    lineHeight: 18,
    color: stitch.onSurface,
  },
  headText: {
    fontWeight: "700",
    color: stitch.secondary,
    textTransform: "uppercase",
    fontSize: 11,
    letterSpacing: 0.3,
  },
  colFecha: { width: 110, flexGrow: 1 },
  colTicket: { width: 110, flexGrow: 1 },
  colEstado: { width: 110 },
  ticket: { fontWeight: "700", color: stitch.primary },
  estadoOk: { fontWeight: "700", color: stitch.successText },
  estadoCurso: { fontWeight: "700", color: "#b26a00" },
});
