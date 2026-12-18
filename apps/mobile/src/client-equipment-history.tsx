import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  loadEquipmentHistory,
  loadList,
  updateEquipmentLocation,
  type EquipmentActiveTicket,
  type EquipmentHistoryEquipment,
  type EquipmentHistoryItem,
  type Row,
} from "./api";
import { EmptyBanner, Icon, OutlineButton, PrimaryButton, Screen } from "./chrome";
import { EmptyPanda } from "./empty-panda";
import { SelectMenu } from "./select-menu";
import { readToken } from "./session";
import { cardShadow, radius, space, stitch, type } from "./theme";

type Tab = "historial" | "sede";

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

function confirmChangeSede(fromLabel: string, toLabel: string): Promise<boolean> {
  const message = `¿Confirmar cambio de sede?\n\nDe: ${fromLabel}\nA: ${toLabel}`;
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return Promise.resolve(window.confirm(message));
  }
  return new Promise((resolve) => {
    Alert.alert("Cambiar sede", message, [
      { text: "Cancelar", style: "cancel", onPress: () => resolve(false) },
      { text: "Guardar", style: "default", onPress: () => resolve(true) },
    ]);
  });
}

type Props = {
  equipmentId: string;
  onBack: () => void;
  visitPath: (ticketId: string) => string;
};

export function ClientEquipmentHistory({ equipmentId, onBack, visitPath }: Props) {
  const [tab, setTab] = useState<Tab>("historial");
  const [equipment, setEquipment] = useState<EquipmentHistoryEquipment | null>(null);
  const [items, setItems] = useState<EquipmentHistoryItem[]>([]);
  const [activeTicket, setActiveTicket] = useState<EquipmentActiveTicket | null>(null);
  const [locations, setLocations] = useState<Row[]>([]);
  const [savedLocationId, setSavedLocationId] = useState("");
  const [draftLocationId, setDraftLocationId] = useState("");
  const [error, setError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [locationOk, setLocationOk] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingLocation, setSavingLocation] = useState(false);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !equipmentId) return;
    setLoading(true);
    try {
      const [data, locs] = await Promise.all([
        loadEquipmentHistory(token, equipmentId),
        loadList(token, "/v1/locations"),
      ]);
      setEquipment(data.equipment);
      setItems(data.items);
      setActiveTicket(data.activeTicket ?? null);
      const companyId = String(data.equipment.company_id ?? "");
      const scoped = locs.items.filter((row) => String(row.company_id ?? "") === companyId);
      setLocations(scoped);
      const current = String(data.equipment.location_id ?? "");
      setSavedLocationId(current);
      setDraftLocationId(current);
      setError("");
      setLocationError("");
      setLocationOk("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el historial");
    } finally {
      setLoading(false);
    }
  }, [equipmentId]);

  useFocusEffect(useCallback(() => {
    void reload();
  }, [reload]));

  const locationOptions = useMemo(
    () =>
      locations.map((row) => ({
        id: String(row.id),
        label: String(row.label ?? "Sede"),
      })),
    [locations],
  );

  const savedLabel =
    locationOptions.find((item) => item.id === savedLocationId)?.label ||
    equipment?.location_label ||
    "Sin sede asignada";
  const draftLabel = locationOptions.find((item) => item.id === draftLocationId)?.label || "—";
  const dirty = Boolean(draftLocationId) && draftLocationId !== savedLocationId;

  async function saveLocation() {
    if (activeTicket) {
      setLocationError(
        `No se puede cambiar de sede con una solicitud activa (${activeTicket.number}).`,
      );
      return;
    }
    if (!dirty) {
      setLocationError("Elige una sede distinta a la actual");
      return;
    }
    if (!(await confirmChangeSede(savedLabel, draftLabel))) return;
    const token = await readToken();
    if (!token) return;
    setSavingLocation(true);
    setLocationError("");
    setLocationOk("");
    try {
      await updateEquipmentLocation(token, equipmentId, draftLocationId);
      setSavedLocationId(draftLocationId);
      setEquipment((prev) =>
        prev
          ? {
              ...prev,
              location_id: draftLocationId,
              location_label: draftLabel,
            }
          : prev,
      );
      setLocationOk("Sede actualizada");
      setTab("historial");
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : "No se pudo cambiar la sede");
    } finally {
      setSavingLocation(false);
    }
  }

  const titleName =
    [equipment?.model_brand, equipment?.model_name].filter(Boolean).join(" ") || "Impresora";

  return (
    <View style={styles.root}>
      <Screen contentStyle={styles.screenPad} scrollKey={tab}>
        <Pressable onPress={onBack} style={styles.backRow}>
          <Text style={styles.back}>← Equipos</Text>
        </Pressable>

        <Text style={styles.title}>{titleName}</Text>
        <Text style={styles.sub}>
          {equipment?.serial ? `N/S ${equipment.serial}` : "Impresora"}
          {savedLabel && savedLabel !== "—" ? ` · ${savedLabel}` : ""}
        </Text>

        <View style={styles.tabs}>
          <Pressable
            onPress={() => setTab("historial")}
            style={[styles.tab, tab === "historial" && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === "historial" && styles.tabTextOn]}>Historial</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setDraftLocationId(savedLocationId);
              setLocationError("");
              setLocationOk("");
              setTab("sede");
            }}
            style={[styles.tab, tab === "sede" && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === "sede" && styles.tabTextOn]}>{savedLocationId ? "Cambiar sede" : "Asignar sede"}</Text>
          </Pressable>
        </View>

        {loading ? <Text style={styles.meta}>Cargando…</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {tab === "historial" ? (
          <>
            {activeTicket ? (
              <Pressable
                onPress={() => router.push(`/client/ticket/${encodeURIComponent(activeTicket.id)}`)}
                style={styles.activeCard}
              >
                <Icon name="assignment" size={20} color={stitch.primary} />
                <View style={styles.activeBody}>
                  <Text style={styles.activeTitle}>Solicitud activa: {activeTicket.number}</Text>
                  <Text style={styles.hint}>
                    No puedes pedir otro servicio hasta que esta solicitud finalice.
                  </Text>
                </View>
                <Icon name="chevron-right" size={22} color={stitch.secondary} />
              </Pressable>
            ) : null}

            {!loading && !error && items.length === 0 ? (
              <EmptyBanner message="Sin visitas registradas para esta impresora" icon="history" />
            ) : null}

            {items.length > 0 ? (
              <View style={styles.tableWrap}>
                <View style={[styles.row, styles.head]}>
                  <Text style={[styles.cell, styles.colFecha, styles.headText]}>Fecha</Text>
                  <Text style={[styles.cell, styles.colTicket, styles.headText]}>Ticket</Text>
                  <Text style={[styles.cell, styles.colUbicacion, styles.headText]}>Ubicación</Text>
                  <Text style={[styles.cell, styles.colEstado, styles.headText]}>Estado</Text>
                </View>
                {items.map((row, index) => {
                  const done = isCompleted(row);
                  return (
                    <Pressable
                      key={row.ticket_id}
                      onPress={() => router.push(visitPath(row.ticket_id))}
                      style={[styles.row, index % 2 === 1 && styles.rowAlt]}
                    >
                      <Text style={[styles.cell, styles.colFecha]} numberOfLines={1}>
                        {formatDate(row.left_at || row.arrived_at || row.updated_at || row.created_at)}
                      </Text>
                      <Text style={[styles.cell, styles.colTicket, styles.ticket]} numberOfLines={1}>
                        {row.ticket_number}
                      </Text>
                      <Text style={[styles.cell, styles.colUbicacion]} numberOfLines={1}>
                        {row.location_label?.trim() || "—"}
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
            ) : null}
          </>
        ) : (
          <View style={styles.sedePanel}>
            <Text style={styles.sedeCurrentLabel}>Sede actual</Text>
            <Text style={styles.sedeCurrent}>{savedLabel}</Text>
            {equipment?.inventory_managed && savedLocationId ? (
              <Text style={styles.hint}>Para trasladar esta impresora, contacta a TecnoQuito.</Text>
            ) : !locationOptions.length && !activeTicket ? (
              <PrimaryButton title="Registrar una sede" onPress={() => router.push({
                pathname: "/client/sedes/[id]", params: { id: "nueva", assignEquipmentId: equipmentId },
              })} />
            ) : activeTicket ? (
              <View style={styles.lockedNote}>
                <EmptyPanda
                  bare
                  title={`No se puede cambiar de sede mientras exista una solicitud activa (${activeTicket.number}).`}
                />
                <OutlineButton
                  title="Ver solicitud activa"
                  onPress={() =>
                    router.push(`/client/ticket/${encodeURIComponent(activeTicket.id)}`)
                  }
                />
              </View>
            ) : (
              <>
                <SelectMenu
                  label="Nueva sede"
                  value={draftLocationId}
                  options={locationOptions}
                  onChange={(next) => {
                    setDraftLocationId(next);
                    setLocationError("");
                    setLocationOk("");
                  }}
                  placeholder="Elegir sede"
                />

                <Text style={styles.hint}>
                  El cambio solo se aplica al pulsar Guardar y confirmar.
                </Text>

                {locationError ? <Text style={styles.error}>{locationError}</Text> : null}
                {locationOk ? <Text style={styles.ok}>{locationOk}</Text> : null}

                <View style={styles.actions}>
                  <OutlineButton
                    title="Cancelar"
                    onPress={() => {
                      setDraftLocationId(savedLocationId);
                      setLocationError("");
                      setLocationOk("");
                      setTab("historial");
                    }}
                  />
                  <PrimaryButton
                    title={savingLocation ? "Guardando…" : "Guardar sede"}
                    disabled={savingLocation || !dirty}
                    onPress={() => void saveLocation()}
                  />
                </View>
              </>
            )}
          </View>
        )}
      </Screen>

      {tab === "historial" && !activeTicket && savedLocationId ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/client/servicios",
              params: {
                equipmentId: String(equipmentId),
                locationId: String(equipment?.location_id || savedLocationId || ""),
              },
            })
          }
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
          accessibilityLabel="Solicitar mantenimiento"
        >
          <Icon name="build" size={26} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  screenPad: { paddingBottom: 96 },
  backRow: { marginBottom: 2 },
  back: { ...type.labelMd, color: stitch.secondary },
  title: { ...type.headlineLg, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginTop: -4, marginBottom: space.sm },
  meta: { ...type.labelMd, color: stitch.secondary },
  error: { ...type.bodyMd, color: stitch.error },
  ok: { ...type.labelMd, color: stitch.successText },
  hint: { ...type.labelMd, color: stitch.secondary, fontSize: 12, lineHeight: 16 },
  tabs: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: stitch.surfaceContainer,
    borderRadius: radius.md,
    padding: 4,
    marginBottom: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  tabOn: { backgroundColor: stitch.primary },
  tabText: { ...type.labelMd, color: stitch.secondary, fontWeight: "700" },
  tabTextOn: { color: "#fff" },
  sedePanel: {
    gap: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ebebeb",
    borderRadius: radius.md,
    padding: 14,
  },
  sedeCurrentLabel: {
    ...type.labelSm,
    color: stitch.secondary,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  sedeCurrent: { ...type.headlineMd, fontSize: 18, color: stitch.onSurface, marginTop: -4 },
  lockedNote: { gap: 10, alignItems: "stretch" },
  actions: { gap: space.sm, marginTop: 4 },
  activeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.22)",
    backgroundColor: "#fff5f5",
    marginBottom: 4,
  },
  activeBody: { flex: 1, minWidth: 0, gap: 2 },
  activeTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  tableWrap: {
    width: "100%",
    alignSelf: "stretch",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  row: {
    width: "100%",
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
    minWidth: 0,
  },
  headText: {
    fontWeight: "700",
    color: stitch.secondary,
    textTransform: "uppercase",
    fontSize: 11,
    letterSpacing: 0.3,
  },
  colFecha: { flex: 1.1 },
  colTicket: { flex: 1.1 },
  colUbicacion: { flex: 1.4 },
  colEstado: { flex: 1 },
  ticket: { fontWeight: "700", color: stitch.primary },
  estadoOk: { fontWeight: "700", color: stitch.successText },
  estadoCurso: { fontWeight: "700", color: "#b26a00" },
  fab: {
    position: "absolute",
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: stitch.primary,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
    ...cardShadow,
  },
  fabPressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
});
