import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadList, type Row } from "../../../src/api";
import { Icon, Screen } from "../../../src/chrome";
import { EmptyPanda } from "../../../src/empty-panda";
import { readToken } from "../../../src/session";
import { cardShadow, radius, stitch, type } from "../../../src/theme";

const MAX_SEDES = 12;

function textOf(row: Row, key: string): string {
  const value = row[key];
  return value == null ? "" : String(value).trim();
}

function SedeCard({ row }: { row: Row }) {
  const label = textOf(row, "label") || "Sede";
  const address = textOf(row, "address");
  const place = [textOf(row, "canton_name"), textOf(row, "province_name")].filter(Boolean).join(", ");
  const phone = textOf(row, "phone");
  const contact = textOf(row, "access_contact");
  const contactTitle = textOf(row, "access_contact_title");
  const equipmentCount = Number(row.equipment_count ?? 0);
  const notes = textOf(row, "notes");

  return (
    <View style={styles.card}>
      <View style={styles.iconWrap}>
        <Icon name="apartment" size={28} color={stitch.primary} />
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {label}
      </Text>
      <Text style={styles.meta} numberOfLines={2}>
        {address || "Sin dirección"}
      </Text>
      <Text style={styles.place} numberOfLines={1}>
        {place || " "}
      </Text>
      <View style={styles.line}>
        <Icon name="call" size={13} color={stitch.secondary} />
        <Text style={styles.lineText} numberOfLines={1}>
          {phone || "Sin teléfono"}
        </Text>
      </View>
      <View style={styles.line}>
        <Icon name="person-outline" size={13} color={stitch.secondary} />
        <Text style={styles.lineText} numberOfLines={1}>
          {contact ? `${contact}${contactTitle ? ` · ${contactTitle}` : ""}` : "Sin contacto"}
        </Text>
      </View>
      <View style={styles.footer}>
        <Text style={styles.equipCount}>
          {equipmentCount === 1 ? "1 equipo" : `${equipmentCount} equipos`}
        </Text>
        <Text style={styles.notes} numberOfLines={2}>
          {notes || "Sin notas de acceso"}
        </Text>
      </View>
    </View>
  );
}

export default function ClientSedes() {
  const [locations, setLocations] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const token = await readToken();
        if (!token) {
          setLoading(false);
          return;
        }
        setLoading(true);
        try {
          const rows = await loadList(token, "/v1/locations");
          if (!active) return;
          setLocations(rows.items);
          setError("");
        } catch (err) {
          if (!active) return;
          setError(err instanceof Error ? err.message : "No se pudieron cargar las sedes");
        } finally {
          setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const showInitialLoading = loading && locations.length === 0 && !error;
  const canAdd = !loading && locations.length < MAX_SEDES;

  return (
    <View style={styles.root}>
      <Screen contentStyle={styles.screenPad}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {showInitialLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={stitch.primary} size="large" />
            <Text style={styles.loadingText}>Cargando sedes…</Text>
          </View>
        ) : null}
        {!loading && locations.length === 0 && !error ? (
          <EmptyPanda sad title="Aún no tienes sedes registradas" />
        ) : null}
        {locations.length > 0 ? (
          <View style={styles.grid}>
            {locations.map((row) => (
              <Pressable
                key={String(row.id)}
                style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
                onPress={() => router.push(`/client/sedes/${encodeURIComponent(String(row.id))}`)}
                accessibilityLabel={`Editar ${textOf(row, "label") || "sede"}`}
              >
                <SedeCard row={row} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </Screen>
      {canAdd ? (
        <Pressable
          onPress={() => router.push("/client/sedes/nueva")}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
          accessibilityLabel="Agregar sede"
        >
          <Icon name="add" size={28} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  screenPad: { paddingBottom: 96 },
  loading: { alignItems: "center", justifyContent: "center", gap: 12, paddingVertical: 48 },
  loadingText: { ...type.labelMd, color: stitch.secondary },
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
  error: { ...type.labelMd, color: stitch.error },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "stretch",
    rowGap: 12,
  },
  cell: { width: "48%" },
  pressed: { opacity: 0.94, transform: [{ scale: 0.985 }] },
  card: {
    width: "100%",
    minHeight: 236,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ebebeb",
    borderRadius: radius.md,
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 5,
    overflow: "hidden",
    ...cardShadow,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#fff1f1",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  name: {
    ...type.labelMd,
    color: stitch.onSurface,
    fontWeight: "700",
    textAlign: "center",
    minHeight: 36,
  },
  meta: { fontSize: 12, lineHeight: 16, color: stitch.onSurface, textAlign: "center", minHeight: 32 },
  place: { fontSize: 11, color: stitch.primary, fontWeight: "700", textAlign: "center", minHeight: 16 },
  line: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 16 },
  lineText: { flex: 1, fontSize: 11, lineHeight: 15, color: stitch.secondary },
  footer: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: stitch.surfaceContainer,
    gap: 4,
  },
  equipCount: { fontSize: 12, fontWeight: "700", color: stitch.onSurface },
  notes: { fontSize: 10, lineHeight: 14, color: stitch.secondary, minHeight: 28 },
});
