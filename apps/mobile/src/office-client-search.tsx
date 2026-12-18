import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { useFocusEffect } from "expo-router";
import { loadCompanies, mediaObjectUrl, type CompanyListItem } from "./api";
import { Icon } from "./chrome";
import { EmptyPanda } from "./empty-panda";
import { readToken } from "./session";
import { cardShadow, radius, space, stitch, type } from "./theme";

const PAGE_SIZE = 20;

function formatRegisteredAt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    month: "short",
    year: "numeric",
  }).format(date);
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

const MIN_MATCH_QUERY = 4;
const PICKER_MAX = 12;

function PersonAvatar({ imageKey, size = 40 }: { imageKey?: string | null; size?: number }) {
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

/** Cliente elegido: se mantiene visible mientras completas el formulario. */
export function OfficeClientSelectedCard({
  company,
  onClear,
}: {
  company: CompanyListItem;
  onClear: () => void;
}) {
  return (
    <View style={styles.selectedCard}>
      <View style={styles.selectedMain}>
        <PersonAvatar imageKey={company.contact_image} size={44} />
        <View style={styles.nameWrap}>
          <Text style={styles.selectedLabel}>Cliente</Text>
          <Text style={styles.name} numberOfLines={2}>
            {company.name}
          </Text>
          {company.contact_name && company.contact_name !== company.name ? (
            <Text style={styles.subName} numberOfLines={1}>
              {company.contact_name}
            </Text>
          ) : null}
          {company.ruc ? <Text style={styles.selectedMeta}>RUC/cédula {company.ruc}</Text> : null}
        </View>
        <Icon name="check-circle" size={26} color={stitch.successText} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Buscar otro cliente"
        onPress={onClear}
        style={({ pressed }) => [styles.clearPick, pressed && { opacity: 0.75 }]}
      >
        <Icon name="search" size={18} color={stitch.primary} />
        <Text style={styles.clearPickText}>Buscar otro cliente</Text>
      </Pressable>
    </View>
  );
}

export function OfficeClientSearch({
  onSelect,
  querySeed,
  hideCountLine,
  onCountChange,
  matchOnly,
}: {
  onSelect: (companyId: string, row: CompanyListItem) => void;
  /** Prellena el buscador (p. ej. tras registrar un cliente). */
  querySeed?: string;
  hideCountLine?: boolean;
  onCountChange?: (count: number) => void;
  /** Solo muestra coincidencias al escribir (sin listar todos los clientes). */
  matchOnly?: boolean;
}) {
  const [rows, setRows] = useState<CompanyListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setError("");
    try {
      setRows((await loadCompanies(token)).items);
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

  useEffect(() => {
    if (querySeed?.trim()) {
      setQuery(querySeed.trim());
      setPage(0);
    }
  }, [querySeed]);

  useEffect(() => {
    onCountChange?.(rows.length);
  }, [rows.length, onCountChange]);

  const trimmedQuery = query.trim();
  const queryReady = trimmedQuery.length >= MIN_MATCH_QUERY || digitsOnly(trimmedQuery).length >= MIN_MATCH_QUERY;

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    const digits = digitsOnly(query);
    const list = [...rows].sort((a, b) => a.name.localeCompare(b.name, "es"));
    if (matchOnly && !queryReady) return [];
    if (!q && !digits) return matchOnly ? [] : list;
    return list.filter((row) => {
      const byName = row.name.toLowerCase().includes(q);
      const byContact = (row.contact_name ?? "").toLowerCase().includes(q);
      const byEmail = (row.contact_email ?? "").toLowerCase().includes(q);
      const byRuc = (row.ruc ?? "").toLowerCase().includes(q) || (digits && (row.ruc ?? "").includes(digits));
      return byName || byContact || byRuc || byEmail;
    });
  }, [rows, query, trimmedQuery, queryReady, matchOnly]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = useMemo(() => {
    const list = matchOnly ? filtered.slice(0, PICKER_MAX) : filtered;
    if (matchOnly) return list;
    const start = safePage * PAGE_SIZE;
    return list.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage, matchOnly]);

  function onQueryChange(value: string) {
    setQuery(value);
    setPage(0);
  }

  return (
    <>
      {hideCountLine ? null : <Text style={styles.sub}>{rows.length} clientes registrados</Text>}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.search}>
        <Icon name="search" size={18} color={stitch.secondary} />
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          placeholder="Buscar por nombre o RUC/cédula"
          placeholderTextColor={stitch.secondary}
          style={styles.searchInput}
        />
      </View>

      {loading && rows.length === 0 ? (
        <View style={{ paddingVertical: 40, alignItems: "center" }}>
          <ActivityIndicator size="large" color={stitch.primary} />
        </View>
      ) : rows.length === 0 && !error && !matchOnly ? (
        <EmptyPanda sad title="Aún no hay clientes" />
      ) : null}

      {rows.length > 0 && (!matchOnly || queryReady) ? (
        <>
          <View style={styles.table}>
            {matchOnly ? null : (
              <View style={styles.head}>
                <Text style={[styles.headCell, styles.colClient]}>Cliente</Text>
                <Text style={[styles.headCell, styles.colDate]}>Registro</Text>
              </View>
            )}
            {filtered.length === 0 ? (
              <Text style={styles.emptyFilter}>Sin coincidencias</Text>
            ) : (
              visible.map((row) => (
                <Pressable
                  key={row.id}
                  onPress={() => onSelect(row.id, row)}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                >
                  <View style={[styles.cell, styles.colClient]}>
                    <PersonAvatar imageKey={row.contact_image} />
                    <View style={styles.nameWrap}>
                      <Text style={styles.name} numberOfLines={1}>
                        {row.name}
                      </Text>
                      {row.contact_name && row.contact_name !== row.name ? (
                        <Text style={styles.subName} numberOfLines={1}>
                          {row.contact_name}
                        </Text>
                      ) : null}
                      {matchOnly && row.ruc ? (
                        <Text style={styles.subName} numberOfLines={1}>
                          RUC/cédula {row.ruc}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  {matchOnly ? (
                    <Icon name="chevron-right" size={22} color={stitch.secondary} />
                  ) : (
                    <Text style={[styles.cellText, styles.colDate]} numberOfLines={1}>
                      {formatRegisteredAt(row.created_at)}
                    </Text>
                  )}
                </Pressable>
              ))
            )}
          </View>
          {matchOnly && filtered.length > PICKER_MAX ? (
            <Text style={styles.matchHint}>Mostrando las primeras {PICKER_MAX} coincidencias. Afina la búsqueda.</Text>
          ) : null}
          {!matchOnly && filtered.length > PAGE_SIZE ? (
            <View style={styles.pager}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Página anterior"
                disabled={safePage <= 0}
                onPress={() => setPage((prev) => Math.max(0, Math.min(prev, pageCount - 1) - 1))}
                style={({ pressed }) => [
                  styles.pageBtn,
                  safePage <= 0 && styles.pageBtnDisabled,
                  pressed && safePage > 0 && { opacity: 0.75 },
                ]}
              >
                <Icon name="chevron-left" size={22} color={stitch.onSurface} />
              </Pressable>
              <Text style={styles.pageLabel}>
                {safePage + 1} / {pageCount}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Página siguiente"
                disabled={safePage >= pageCount - 1}
                onPress={() => setPage((prev) => Math.min(pageCount - 1, Math.min(prev, pageCount - 1) + 1))}
                style={({ pressed }) => [
                  styles.pageBtn,
                  safePage >= pageCount - 1 && styles.pageBtnDisabled,
                  pressed && safePage < pageCount - 1 && { opacity: 0.75 },
                ]}
              >
                <Icon name="chevron-right" size={22} color={stitch.onSurface} />
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  sub: { ...type.bodyMd, color: stitch.secondary },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, ...type.bodyMd, color: stitch.onSurface, outlineStyle: "none" } as never,
  error: { color: stitch.primary, fontWeight: "600" },
  table: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    overflow: "hidden",
    ...cardShadow,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: stitch.surfaceContainerLow,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainerHigh,
    gap: 8,
  },
  headCell: { ...type.labelSm, color: stitch.secondary, textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
    gap: 8,
  },
  rowPressed: { backgroundColor: stitch.surfaceContainerLow },
  cell: { flexDirection: "row", alignItems: "center", gap: 10 },
  cellText: { ...type.bodyMd, color: stitch.onSurface },
  colClient: { flex: 1, minWidth: 0 },
  colDate: { flex: 0.45, minWidth: 0, textAlign: "right" as const },
  nameWrap: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  subName: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0 },
  emptyFilter: { ...type.bodyMd, color: stitch.secondary, padding: space.md, textAlign: "center" },
  pager: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingVertical: 4,
  },
  pageBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  pageBtnDisabled: { opacity: 0.35 },
  pageLabel: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", minWidth: 64, textAlign: "center" },
  matchHint: { ...type.bodyMd, color: stitch.secondary, textAlign: "center", paddingVertical: 8 },
  selectedCard: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.successText,
    padding: 14,
    gap: 12,
    ...cardShadow,
  },
  selectedMain: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  selectedLabel: { ...type.labelSm, color: stitch.secondary, textTransform: "uppercase", letterSpacing: 0.4 },
  selectedMeta: { ...type.labelSm, color: stitch.secondary, marginTop: 2 },
  clearPick: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", minHeight: 36 },
  clearPickText: { fontSize: 13, fontWeight: "600", color: stitch.primary },
});