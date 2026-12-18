import { useCallback, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { loadList, mediaObjectUrl, type Row } from "../../../src/api";
import {
  Badge,
  Icon,
  Screen,
  equipmentLabel,
  equipmentTone,
} from "../../../src/chrome";
import { readToken } from "../../../src/session";
import { EmptyPanda } from "../../../src/empty-panda";
import { cardShadow, radius, stitch, type } from "../../../src/theme";

function firstImageKey(row: Row): string | null {
  const catalog = row.catalog_image_key;
  if (typeof catalog === "string" && catalog.trim()) return catalog.trim();
  const raw = row.model_image_keys_json;
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0]) return parsed[0];
  } catch {
    return null;
  }
  return null;
}

function parseJsonList(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => String(item)).filter(Boolean);
  } catch {
    return [];
  }
}

function formatDate(iso: unknown): string | null {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("es-EC", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default function Equipos() {
  const [rows, setRows] = useState<Row[]>([]);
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
          const equipment = await loadList(token, "/v1/equipment");
          if (!active) return;
          setRows(equipment.items);
          setError("");
        } catch (err) {
          if (!active) return;
          setError(err instanceof Error ? err.message : "No se pudo cargar");
        } finally {
          setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const showInitialLoading = loading && rows.length === 0 && !error;

  return (
    <Screen>
      <Text style={styles.title}>Mis equipos</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {showInitialLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={stitch.primary} size="large" />
          <Text style={styles.loadingText}>Cargando equipos…</Text>
        </View>
      ) : null}
      {!loading && rows.length === 0 && !error ? (
        <EmptyPanda sad title="No hay impresoras registradas" />
      ) : null}

      <View style={styles.equipBlock}>
        {rows.map((row) => {
          const imageKey = firstImageKey(row);
          const brand = String(row.model_brand ?? "").trim();
          const name = String(row.model_name ?? row.model_id ?? "Impresora").trim();
          const title = String(row.model_title ?? "").trim();
          const sedeName = String(row.location_label ?? "").trim() || "Sin sede asignada";
          const family = String(row.model_family ?? "").trim();
          const sku = String(row.catalog_sku ?? "").trim();
          const ppm = row.model_ppm == null ? null : Number(row.model_ppm);
          const formats = parseJsonList(row.model_formats_json);
          const bullets = parseJsonList(row.model_bullets_json);
          const description = String(row.model_description ?? "").trim();
          const nextPrev = formatDate(row.next_preventive_at);
          const created = formatDate(row.created_at);
          const specs = [
            family ? `Serie ${family}` : null,
            ppm != null && Number.isFinite(ppm) ? `${ppm} ppm` : null,
            formats.length ? formats.join(" · ") : null,
            row.model_android === 1 || row.model_android === "1" ? "Android" : null,
            row.model_duplex_scanner === 1 || row.model_duplex_scanner === "1"
              ? "Escáner dúplex"
              : null,
            row.model_finisher === 1 || row.model_finisher === "1" ? "Finisher" : null,
          ].filter(Boolean) as string[];

          return (
            <Pressable
              key={String(row.id)}
              style={({ pressed }) => [styles.equipCard, pressed && { opacity: 0.94 }]}
              onPress={() =>
                router.push(`/client/equipos/${encodeURIComponent(String(row.id))}`)
              }
              accessibilityLabel={`Historial de ${name}`}
            >
              <View style={[styles.equipPhoto, imageKey ? styles.equipPhotoWhite : null]}>
                {imageKey ? (
                  <Image
                    source={{ uri: mediaObjectUrl(imageKey) }}
                    style={styles.equipPhotoImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Icon name="print" size={48} color="#fff" />
                )}
              </View>
              <View style={styles.equipHead}>
                <View style={styles.equipBody}>
                  {brand ? <Text style={styles.equipBrand}>{brand}</Text> : null}
                  <Text style={styles.equipName}>{name}</Text>
                  {sedeName ? (
                    <Text style={styles.equipSede} numberOfLines={1}>
                      {sedeName}
                    </Text>
                  ) : null}
                  {title && title !== name ? (
                    <Text style={styles.equipTitle} numberOfLines={2}>
                      {title}
                    </Text>
                  ) : null}
                </View>
                <Badge
                  text={equipmentLabel(String(row.status))}
                  tone={equipmentTone(String(row.status))}
                />
              </View>
              <Text style={styles.equipSerial}>N/S {String(row.serial)}</Text>
              {sku ? <Text style={styles.equipSerial}>SKU {sku}</Text> : null}
              {specs.length ? (
                <Text style={styles.equipSpecs} numberOfLines={3}>
                  {specs.join(" · ")}
                </Text>
              ) : null}
              {nextPrev ? (
                <Text style={styles.equipMeta}>Próximo preventivo: {nextPrev}</Text>
              ) : null}
              {created ? <Text style={styles.equipMeta}>Registrada: {created}</Text> : null}
              {bullets.length ? (
                <View style={styles.bulletList}>
                  {bullets.slice(0, 4).map((item) => (
                    <Text key={item} style={styles.bullet} numberOfLines={2}>
                      • {item}
                    </Text>
                  ))}
                </View>
              ) : null}
              {description ? (
                <Text style={styles.equipDesc} numberOfLines={4}>
                  {description}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headlineLg, color: stitch.onSurface },
  error: { ...type.labelMd, color: stitch.error },
  loading: { alignItems: "center", justifyContent: "center", gap: 12, paddingVertical: 48 },
  loadingText: { ...type.labelMd, color: stitch.secondary },
  equipBlock: { gap: 12 },
  equipCard: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ebebeb",
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
    overflow: "hidden",
    ...cardShadow,
  },
  equipPhoto: {
    width: "100%",
    aspectRatio: 1.25,
    borderRadius: radius.sm,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  equipPhotoWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  equipPhotoImage: { width: "100%", height: "100%" },
  equipHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  equipBody: { flex: 1, minWidth: 0, gap: 2 },
  equipBrand: { fontSize: 12, color: stitch.primary, fontWeight: "700" },
  equipName: { ...type.headlineMd, fontSize: 18, color: stitch.onSurface },
  equipSede: { fontSize: 13, color: stitch.primary, fontWeight: "600" },
  equipTitle: { fontSize: 13, color: stitch.secondary },
  equipSerial: { fontSize: 13, color: stitch.secondary, fontWeight: "600" },
  equipSpecs: { fontSize: 13, lineHeight: 18, color: stitch.onSurface },
  equipMeta: { fontSize: 12, color: stitch.secondary },
  bulletList: { gap: 2 },
  bullet: { fontSize: 12, lineHeight: 16, color: stitch.onSurface },
  equipDesc: { fontSize: 12, lineHeight: 17, color: stitch.secondary },
});
