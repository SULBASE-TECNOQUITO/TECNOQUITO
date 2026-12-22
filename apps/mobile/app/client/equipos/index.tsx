import { useCallback, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  createEquipment,
  loadList,
  loadMe,
  loadModels,
  mediaObjectUrl,
  type Row,
} from "../../../src/api";
import {
  Badge,
  Card,
  Icon,
  OutlineButton,
  PrimaryButton,
  Screen,
  equipmentLabel,
  equipmentTone,
} from "../../../src/chrome";
import { InventoryCamera } from "../../../src/inventory-camera";
import { SelectMenu } from "../../../src/select-menu";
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
  const [locations, setLocations] = useState<Row[]>([]);
  const [models, setModels] = useState<Row[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [locationId, setLocationId] = useState("");
  const [modelId, setModelId] = useState("");
  const [serial, setSerial] = useState("");
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async (isActive?: () => boolean) => {
    const token = await readToken();
    if (!token) {
      if (!isActive || isActive()) setLoading(false);
      return;
    }
    if (!isActive || isActive()) setLoading(true);
    try {
      const [me, equipment, locs, modelRes] = await Promise.all([
        loadMe(token),
        loadList(token, "/v1/equipment"),
        loadList(token, "/v1/locations"),
        loadModels(token),
      ]);
      if (isActive && !isActive()) return;
      setCompanyId(me.company?.id ?? null);
      setRows(equipment.items);
      setLocations(locs.items);
      setModels(modelRes.models);
      if (locs.items.length === 1 && !locationId) {
        setLocationId(String(locs.items[0].id));
      }
      setError("");
    } catch (err) {
      if (isActive && !isActive()) return;
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    } finally {
      if (!isActive || isActive()) setLoading(false);
    }
  }, [locationId]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void refresh(() => active);
      return () => {
        active = false;
      };
    }, [refresh]),
  );

  async function submitEquipment() {
    setFormError("");
    setNotice("");
    if (!companyId) {
      setFormError("Primero completa los datos de tu empresa.");
      return;
    }
    if (!locationId) {
      setFormError("Selecciona una sede.");
      return;
    }
    if (!modelId) {
      setFormError("Selecciona el modelo de la impresora.");
      return;
    }
    if (!serial.trim()) {
      setFormError("Ingresa o escanea el número de serie.");
      return;
    }
    const token = await readToken();
    if (!token) return;
    setSaving(true);
    try {
      await createEquipment(token, companyId, {
        locationId,
        modelId,
        serial: serial.trim(),
      });
      setSerial("");
      setModelId("");
      setScanning(false);
      setAdding(false);
      setNotice("Equipo agregado correctamente.");
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo registrar el equipo");
    } finally {
      setSaving(false);
    }
  }

  const showInitialLoading = loading && rows.length === 0 && !error;

  return (
    <Screen>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Mis equipos</Text>
        <Pressable
          onPress={() => {
            setAdding((prev) => !prev);
            setScanning(false);
            setFormError("");
            setNotice("");
          }}
          style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel="Agregar equipo"
        >
          <Icon name={adding ? "close" : "add"} size={18} color="#fff" />
          <Text style={styles.addBtnText}>{adding ? "Cerrar" : "Agregar equipo"}</Text>
        </Pressable>
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {adding ? (
        <Card style={styles.addCard}>
          <Text style={styles.addTitle}>Registrar equipo propio</Text>
          <Text style={styles.addHint}>
            Escanea la etiqueta de serie o ingrésalo manualmente para vincular tu impresora a una sede.
          </Text>
          {locations.length === 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.formError}>Primero debes registrar al menos una sede.</Text>
              <OutlineButton
                title="Crear sede"
                onPress={() => router.push("/client/sedes/new")}
              />
            </View>
          ) : (
            <>
              <SelectMenu
                label="Sede *"
                value={locationId}
                options={locations.map((loc) => ({
                  id: String(loc.id),
                  label: String(loc.label || loc.address || loc.id),
                }))}
                onChange={setLocationId}
                placeholder="Elegir sede"
              />
              <SelectMenu
                label="Modelo *"
                value={modelId}
                options={models.map((m) => ({
                  id: String(m.id),
                  label: [m.brand, m.name].filter(Boolean).join(" ") || String(m.id),
                }))}
                onChange={setModelId}
                placeholder="Elegir modelo"
              />
              <View style={styles.serialBlock}>
                <Text style={styles.fieldLabel}>Número de serie *</Text>
                <TextInput
                  style={styles.input}
                  value={serial}
                  onChangeText={setSerial}
                  placeholder="Ej: C3100045892"
                  placeholderTextColor={stitch.secondary}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                {Platform.OS === "web" ? (
                  <OutlineButton
                    title={scanning ? "Cerrar cámara" : "Escanear código"}
                    onPress={() => setScanning((prev) => !prev)}
                  />
                ) : null}
                {scanning && Platform.OS === "web" ? (
                  <InventoryCamera
                    onCode={(code) => {
                      setSerial(code.trim().toUpperCase());
                      setScanning(false);
                    }}
                    onClose={() => setScanning(false)}
                  />
                ) : null}
              </View>
              {formError ? <Text style={styles.formError}>{formError}</Text> : null}
              <PrimaryButton
                title={saving ? "Guardando…" : "Guardar equipo"}
                disabled={saving}
                onPress={() => void submitEquipment()}
              />
            </>
          )}
        </Card>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {showInitialLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={stitch.primary} size="large" />
          <Text style={styles.loadingText}>Cargando equipos…</Text>
        </View>
      ) : null}
      {!loading && rows.length === 0 && !error && !adding ? (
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
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { ...type.headlineLg, color: stitch.onSurface, flex: 1 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: stitch.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.full,
  },
  addBtnText: { ...type.labelMd, color: "#fff", fontWeight: "700" },
  notice: { ...type.labelMd, color: stitch.successText },
  addCard: { gap: 12 },
  addTitle: { ...type.headlineMd, color: stitch.onSurface },
  addHint: { ...type.bodyMd, color: stitch.secondary },
  serialBlock: { gap: 8 },
  fieldLabel: { ...type.labelMd, color: stitch.secondary },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.18)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: stitch.onSurface,
  },
  formError: { ...type.labelMd, color: stitch.error },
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
