import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadTeamTechnicians, mediaObjectUrl, type TeamTechnician } from "./api";
import { Badge, Card, EmptyBanner, Icon, OutlineButton } from "./chrome";
import { readToken } from "./session";
import { cardShadow, radius, space, stitch, type } from "./theme";

function TechAvatar({ imageKey, size = 44 }: { imageKey?: string | null; size?: number }) {
  if (imageKey) {
    return (
      <Image
        source={{ uri: mediaObjectUrl(imageKey) }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: stitch.surfaceContainerHigh }}
        resizeMode="cover"
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: stitch.surfaceContainerHigh,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name="person" size={Math.round(size * 0.55)} color={stitch.secondary} />
    </View>
  );
}

export function OfficeTeamPanel({ onCancel }: { onCancel: () => void }) {
  const [rows, setRows] = useState<TeamTechnician[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    setError("");
    try {
      setRows((await loadTeamTechnicians(token)).technicians);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      return (
        row.name.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        (row.phone ?? "").includes(q) ||
        (row.specialty ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, query]);

  return (
    <Card>
      <Text style={styles.sectionTitle}>Equipo TecnoQuito</Text>
      <Text style={styles.help}>{rows.length} técnicos</Text>

      <View style={styles.search}>
        <Icon name="search" size={18} color={stitch.secondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por nombre, correo o teléfono"
          placeholderTextColor={stitch.secondary}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!loading && filtered.length === 0 ? (
        <EmptyBanner message={query.trim() ? "Sin coincidencias" : "Aún no hay técnicos"} icon="groups" />
      ) : null}

      <View style={styles.list}>
        {filtered.map((tech) => (
          <Pressable
            key={tech.id}
            onPress={() => router.push(`/office/equipo/${encodeURIComponent(tech.id)}`)}
            style={({ pressed }) => [styles.rowWrap, pressed && styles.pressed]}
          >
            <View style={styles.rowCard}>
              <TechAvatar imageKey={tech.image} />
              <View style={styles.rowBody}>
                <Text style={styles.name} numberOfLines={1}>
                  {tech.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {tech.email}
                </Text>
                {tech.phone ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    {tech.phone}
                  </Text>
                ) : null}
              </View>
              <View style={styles.rowRight}>
                <Badge text={tech.accessAllowed ? "Activo" : "Restringido"} tone={tech.accessAllowed ? "ok" : "warn"} />
                <Icon name="chevron-right" size={22} color={stitch.secondary} />
              </View>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.actions}>
        <OutlineButton title="Cancelar" onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { ...type.headlineMd, color: stitch.onSurface },
  help: { ...type.bodyMd, color: stitch.secondary, marginBottom: space.sm },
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
    marginBottom: space.md,
    ...cardShadow,
  },
  searchInput: { flex: 1, ...type.bodyMd, color: stitch.onSurface, padding: 0 },
  error: { ...type.labelMd, color: stitch.error, marginBottom: space.sm },
  list: { gap: space.sm, marginBottom: space.sm },
  rowWrap: { borderRadius: radius.lg },
  pressed: { opacity: 0.85 },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.bodyLg, fontWeight: "600", color: stitch.onSurface },
  meta: { ...type.labelMd, color: stitch.secondary },
  rowRight: { alignItems: "flex-end", gap: 6 },
  actions: { gap: space.sm, marginTop: 4 },
});
