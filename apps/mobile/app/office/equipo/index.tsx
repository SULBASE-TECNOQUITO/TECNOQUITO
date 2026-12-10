import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadTeamTechnicians, mediaObjectUrl, type TeamTechnician } from "../../../src/api";
import { Badge, Card, EmptyBanner, Icon, Screen } from "../../../src/chrome";
import { readToken } from "../../../src/session";
import { cardShadow, radius, space, stitch, type } from "../../../src/theme";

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

export default function EquipoTecnoQuito() {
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
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
        <Icon name="arrow-back" size={22} color={stitch.onSurface} />
        <Text style={styles.backText}>Perfil</Text>
      </Pressable>

      <Text style={styles.title}>Equipo TecnoQuito</Text>
      <Text style={styles.sub}>{rows.length} técnicos</Text>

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
            <Card style={styles.rowCard}>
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
            </Card>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: space.sm },
  backText: { ...type.labelMd, color: stitch.onSurface },
  title: { ...type.headlineMd, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginBottom: space.md },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    marginBottom: space.md,
    ...cardShadow,
  },
  searchInput: { flex: 1, ...type.bodyMd, color: stitch.onSurface, padding: 0 },
  error: { ...type.labelMd, color: stitch.error, marginBottom: space.sm },
  list: { gap: space.sm, paddingBottom: space.xl },
  rowWrap: { borderRadius: radius.lg },
  pressed: { opacity: 0.85 },
  rowCard: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.bodyLg, fontWeight: "600", color: stitch.onSurface },
  meta: { ...type.labelMd, color: stitch.secondary },
  rowRight: { alignItems: "flex-end", gap: 6 },
});
