import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadControlEvents, type ControlEvent } from "../../../../src/api";
import { Badge, Card, EmptyBanner, Icon, OutlineButton, Screen } from "../../../../src/chrome";
import { currentProfile, readToken } from "../../../../src/session";
import { cardShadow, radius, space, stitch, type } from "../../../../src/theme";

const ROLE_FILTERS = [
  { id: "all", label: "Todos" },
  { id: "admin", label: "Admins" },
  { id: "technician", label: "Técnicos" },
  { id: "supervisor", label: "Superadmin" },
] as const;

const AREA_FILTERS = [
  { id: "all", label: "Todo" },
  { id: "tickets", label: "Tickets" },
  { id: "inventory", label: "Inventario" },
  { id: "rentals", label: "Alquileres" },
  { id: "admin", label: "Admin" },
] as const;

const ROLE_BADGE_LABEL: Record<string, string> = {
  supervisor: "Superadmin",
  admin: "Admin",
  technician: "Técnico",
  client: "Cliente",
  system: "Sistema",
};

const AREA_LABEL: Record<ControlEvent["area"], string> = {
  admin: "Administración",
  tickets: "Tickets",
  inventory: "Inventario",
  rentals: "Alquileres",
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function AdminControlScreen() {
  const isSuperAdmin = currentProfile()?.role === "supervisor";
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [events, setEvents] = useState<ControlEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await loadControlEvents(token, {
        role: roleFilter,
        area: areaFilter,
        q: query,
        limit: 120,
      });
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el historial de control");
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, roleFilter, areaFilter, query]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (!isSuperAdmin) {
    return (
      <Screen>
        <Card>
          <Text style={styles.sectionTitle}>Acceso restringido</Text>
          <Text style={styles.help}>Solo el Superadmin puede revisar la bitácora de Control.</Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Pressable onPress={() => router.navigate("/office/administracion")} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Administración</Text>
      </Pressable>

      <Card style={styles.card}>
        <Text style={styles.title}>Control y auditoría</Text>
        <Text style={styles.help}>
          Registro de solo lectura con todos los cambios realizados por administradores, técnicos y superadmin en tickets, inventario, alquileres y accesos.
        </Text>

        <View style={styles.search}>
          <Icon name="search" size={18} color={stitch.secondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void reload()}
            placeholder="Buscar por persona, ticket o serie…"
            placeholderTextColor={stitch.secondary}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <Text style={styles.filterLabel}>Rol</Text>
        <View style={styles.chipRow}>
          {ROLE_FILTERS.map((item) => {
            const on = roleFilter === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setRoleFilter(item.id)}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.filterLabel}>Área</Text>
        <View style={styles.chipRow}>
          {AREA_FILTERS.map((item) => {
            const on = areaFilter === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setAreaFilter(item.id)}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <OutlineButton title={loading ? "Actualizando…" : "Actualizar"} onPress={() => void reload()} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Movimientos recientes</Text>
        <Text style={styles.help}>{events.length} registro{events.length === 1 ? "" : "s"}</Text>

        {!loading && events.length === 0 ? (
          <EmptyBanner message="No hay registros con esos filtros" icon="fact-check" />
        ) : null}

        <View style={styles.list}>
          {events.map((event) => {
            const roleText = ROLE_BADGE_LABEL[event.actorRole] ?? event.actorRole;
            const roleTone =
              event.actorRole === "supervisor"
                ? "ok"
                : event.actorRole === "admin"
                  ? "type"
                  : "neutral";
            const row = (
              <View style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <Text style={styles.actor} numberOfLines={1}>
                    {event.actorName}
                  </Text>
                  <Badge text={roleText} tone={roleTone} />
                </View>
                <Text style={styles.summary}>{event.summary}</Text>
                {event.detail ? <Text style={styles.detail}>{event.detail}</Text> : null}
                <View style={styles.rowFooter}>
                  <Text style={styles.meta}>{AREA_LABEL[event.area]}</Text>
                  <Text style={styles.meta}>{formatDateTime(event.at)}</Text>
                </View>
              </View>
            );

            if (event.ticketId) {
              return (
                <Pressable
                  key={event.id}
                  onPress={() => router.push(`/office/ticket/${encodeURIComponent(event.ticketId!)}`)}
                  style={({ pressed }) => pressed && { opacity: 0.85 }}
                >
                  {row}
                </Pressable>
              );
            }
            return <View key={event.id}>{row}</View>;
          })}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { ...type.labelMd, color: stitch.secondary },
  card: { gap: 10, marginBottom: space.md },
  title: { ...type.headlineMd, color: stitch.onSurface },
  sectionTitle: { ...type.headlineMd, fontSize: 18, color: stitch.onSurface },
  help: { ...type.bodyMd, color: stitch.secondary },
  filterLabel: { ...type.labelSm, color: stitch.secondary, fontWeight: "700", marginTop: 2 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, ...type.bodyMd, color: stitch.onSurface, padding: 0 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: "#fff",
  },
  chipOn: {
    borderColor: stitch.primary,
    backgroundColor: stitch.onPrimaryContainer,
  },
  chipText: { ...type.labelMd, color: stitch.secondary, fontWeight: "600" },
  chipTextOn: { color: stitch.primary, fontWeight: "700" },
  error: { ...type.labelMd, color: stitch.error },
  list: { gap: 8 },
  rowCard: {
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#ebebeb",
    backgroundColor: "#fff",
    gap: 4,
    ...cardShadow,
  },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  actor: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "700", flex: 1 },
  summary: { ...type.bodyMd, color: stitch.onSurface },
  detail: { ...type.labelSm, color: stitch.secondary },
  rowFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 2 },
  meta: { ...type.labelSm, color: stitch.secondary },
});
