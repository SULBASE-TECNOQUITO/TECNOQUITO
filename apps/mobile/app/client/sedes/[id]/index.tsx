import { useCallback, useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  createLocation,
  loadGeo,
  loadList,
  loadMe,
  mediaObjectUrl,
  updateLocation,
  type GeoCanton,
  type GeoProvince,
  type Row,
} from "../../../../src/api";
import {
  Badge,
  Icon,
  OutlineButton,
  PrimaryButton,
  Screen,
  equipmentLabel,
  equipmentTone,
} from "../../../../src/chrome";
import { type Coords } from "../../../../src/geo";
import { EmptyPanda } from "../../../../src/empty-panda";
import {
  LocationPinControls,
  type LocationPinControlsHandle,
} from "../../../../src/location-pin-controls";
import { PhoneField } from "../../../../src/phone-field";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  parseStoredPhone,
  validateNationalPhone,
} from "../../../../src/phone-countries";
import { SelectMenu } from "../../../../src/select-menu";
import { SentSuccessOverlay } from "../../../../src/sent-success";
import { ACCESS_CONTACT_MAX, ACCESS_CONTACT_TITLE_MAX, ACCESS_NOTES_MAX } from "../../../../src/location-limits";
import { readToken } from "../../../../src/session";
import { cardShadow, radius, stitch, type } from "../../../../src/theme";

type Tab = "sede" | "equipos";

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

type Draft = {
  label: string;
  address: string;
  provinceId: string;
  cantonId: string;
  accessContact: string;
  accessContactTitle: string;
  notes: string;
};

const emptyDraft: Draft = {
  label: "",
  address: "",
  provinceId: "",
  cantonId: "",
  accessContact: "",
  accessContactTitle: "",
  notes: "",
};

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={stitch.secondary}
        multiline={multiline}
        maxLength={maxLength}
        style={[styles.input, multiline && styles.inputMulti]}
      />
    </View>
  );
}

export default function ClientSedeForm() {
  const { id, assignEquipmentId } = useLocalSearchParams<{ id: string; assignEquipmentId?: string }>();
  const isNew = id === "nueva";
  const pinRef = useRef<LocationPinControlsHandle>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [pin, setPin] = useState<Coords | null>(null);
  const [pinAttempted, setPinAttempted] = useState(false);
  const [phoneCountryId, setPhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [phoneNational, setPhoneNational] = useState("");
  const [provinces, setProvinces] = useState<GeoProvince[]>([]);
  const [cantons, setCantons] = useState<GeoCanton[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [meInfo, setMeInfo] = useState<{ name: string; companyName: string; countryId: string; national: string } | null>(null);
  const [tab, setTab] = useState<Tab>("sede");
  const [equipment, setEquipment] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedTitle, setSavedTitle] = useState("");
  const finishSaved = useCallback(() => {
    if (isNew && assignEquipmentId) {
      router.dismissTo({ pathname: "/client/equipos/[equipmentId]", params: { equipmentId: assignEquipmentId } });
    } else {
      router.replace("/client/sedes");
    }
  }, [isNew, assignEquipmentId]);
  const [ready, setReady] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const token = await readToken();
        if (!token || !id) return;
        setReady(false);
        setPinAttempted(false);
        setTab("sede");
        try {
          const [me, geo, equipmentRows] = await Promise.all([
            loadMe(token),
            loadGeo(token),
            loadList(token, "/v1/equipment"),
          ]);
          const target = isNew && assignEquipmentId
            ? equipmentRows.items.find((row) => String(row.id) === assignEquipmentId)
            : null;
          setCompanyId(target ? String(target.company_id) : me.company?.id ?? null);
          setProvinces(geo.provinces);
          setCantons(geo.cantons);
          const mePhone = parseStoredPhone(me.phone);
          setMeInfo({
            name: me.name?.trim() || "",
            companyName: me.company?.name?.trim() || "",
            countryId: mePhone.countryId,
            national: mePhone.national,
          });
          if (isNew) {
            setDraft({
              ...emptyDraft,
              accessContact: me.name?.trim() || "",
              accessContactTitle: "Contacto",
              notes: "Entrar por recepción principal.",
            });
            setPin(null);
            setPhoneCountryId(mePhone.countryId);
            setPhoneNational(mePhone.national);
            setEquipment([]);
          } else {
            const rows = await loadList(token, "/v1/locations");
            const loc = rows.items.find((row: Row) => String(row.id) === id);
            if (!loc) throw new Error("Sede no encontrada");
            const parsed = parseStoredPhone(loc.phone == null ? "" : String(loc.phone));
            const lat = loc.latitude == null ? null : Number(loc.latitude);
            const lng = loc.longitude == null ? null : Number(loc.longitude);
            const hasPin =
              lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
            const contact =
              loc.access_contact == null || String(loc.access_contact).trim() === ""
                ? me.name?.trim() || ""
                : String(loc.access_contact);
            const title =
              loc.access_contact_title == null || String(loc.access_contact_title).trim() === ""
                ? "Contacto"
                : String(loc.access_contact_title);
            const notes =
              loc.notes == null || String(loc.notes).trim() === ""
                ? "Entrar por recepción principal."
                : String(loc.notes);
            const phone = parsed.national.trim() !== "" ? parsed : mePhone;
            setDraft({
              label: String(loc.label ?? ""),
              address: String(loc.address ?? ""),
              provinceId: String(loc.province_id ?? ""),
              cantonId: String(loc.canton_id ?? ""),
              accessContact: contact,
              accessContactTitle: title,
              notes,
            });
            setPin(hasPin ? { latitude: lat!, longitude: lng! } : null);
            setPhoneCountryId(phone.countryId);
            setPhoneNational(phone.national);
            setEquipment(
              equipmentRows.items.filter((row) => String(row.location_id ?? "") === String(id)),
            );
          }
          setError("");
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo cargar");
        } finally {
          setReady(true);
        }
      })();
    }, [id, isNew, assignEquipmentId]),
  );

  const cantonOptions = useMemo(
    () =>
      cantons
        .filter((item) => !draft.provinceId || item.province_id === draft.provinceId)
        .map((item) => ({ id: item.id, label: item.name })),
    [cantons, draft.provinceId],
  );

  async function save() {
    if (!draft.label.trim()) {
      setError("El nombre de la sede es obligatorio.");
      return;
    }
    if (!draft.address.trim()) {
      setError("La dirección es obligatoria.");
      return;
    }
    if (!draft.provinceId || !draft.cantonId) {
      setError("Provincia y cantón son obligatorios.");
      return;
    }
    if (!draft.accessContact.trim()) {
      setError("La persona de contacto es obligatoria.");
      return;
    }
    if (!draft.accessContactTitle.trim()) {
      setError("El cargo es obligatorio.");
      return;
    }
    if (!draft.notes.trim()) {
      setError("Las observaciones son obligatorias.");
      return;
    }
    const phoneError = validateNationalPhone(phoneCountryId, phoneNational);
    if (phoneError) {
      setError(phoneError);
      return;
    }
    const phone = formatE164(phoneCountryId, phoneNational);
    if (!phone) {
      setError("Teléfono inválido");
      return;
    }
    setPinAttempted(true);
    const ensured = pinRef.current?.ensureSelected() ?? pin;
    if (!ensured || !Number.isFinite(ensured.latitude) || !Number.isFinite(ensured.longitude)) {
      setError("Coloca la sede en el mapa antes de guardar.");
      return;
    }
    const token = await readToken();
    if (!token) return;
    setBusy(true);
    setError("");
    const body = {
      label: draft.label.trim(),
      address: draft.address.trim(),
      provinceId: draft.provinceId,
      cantonId: draft.cantonId,
      phone,
      accessContact: draft.accessContact.trim(),
      accessContactTitle: draft.accessContactTitle.trim(),
      notes: draft.notes.trim(),
      latitude: ensured.latitude,
      longitude: ensured.longitude,
    };
    try {
      if (isNew) {
        if (!companyId) throw new Error("No hay empresa asociada");
        await createLocation(token, companyId, body);
      } else {
        await updateLocation(token, id, body);
      }
      setSavedTitle(isNew ? "Sede creada" : "Sede actualizada");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  if (savedTitle) {
    return <SentSuccessOverlay title={savedTitle} subtitle={"La sede quedó guardada correctamente."} onDone={finishSaved} />;
  }

  return (
    <Screen>
      <Pressable
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/client/sedes");
        }}
        style={styles.back}
        hitSlop={8}
      >
        <Icon name="arrow-back" size={22} color={stitch.onSurface} />
        <Text style={styles.backText}>Sedes</Text>
      </Pressable>

      {isNew ? (
        <Text style={styles.title}>Nueva sede</Text>
      ) : (
        <View style={styles.tabs}>
          <Pressable
            onPress={() => setTab("sede")}
            style={[styles.tab, tab === "sede" && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === "sede" && styles.tabTextOn]}>Sede</Text>
          </Pressable>
          <Pressable
            onPress={() => setTab("equipos")}
            style={[styles.tab, tab === "equipos" && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === "equipos" && styles.tabTextOn]}>Equipos</Text>
          </Pressable>
        </View>
      )}

      {!ready ? <Text style={styles.hint}>Cargando…</Text> : null}

      {tab === "sede" || isNew ? (
        <>
          <View style={styles.form}>
            <Field
              label="Nombre *"
              value={draft.label}
              onChangeText={(label) => setDraft((prev) => ({ ...prev, label }))}
              placeholder="Oficina Principal"
            />
            <Field
              label="Dirección *"
              value={draft.address}
              onChangeText={(address) => setDraft((prev) => ({ ...prev, address }))}
              placeholder="Av. Amazonas N34-120"
              multiline
            />
            <SelectMenu
              label="Provincia *"
              value={draft.provinceId}
              options={provinces.map((item) => ({ id: item.id, label: item.name }))}
              onChange={(provinceId) => setDraft((prev) => ({ ...prev, provinceId, cantonId: "" }))}
              placeholder="Elegir provincia"
            />
            <SelectMenu
              label="Cantón *"
              value={draft.cantonId}
              options={cantonOptions}
              onChange={(cantonId) => setDraft((prev) => ({ ...prev, cantonId }))}
              placeholder="Elegir cantón"
            />
            {meInfo ? (
              <OutlineButton
                title="Mismos datos de la empresa"
                onPress={() => {
                  setDraft((prev) => ({
                    ...prev,
                    accessContact: meInfo.name || meInfo.companyName || prev.accessContact,
                    accessContactTitle: prev.accessContactTitle.trim() || "Representante",
                  }));
                  if (meInfo.national) {
                    setPhoneCountryId(meInfo.countryId);
                    setPhoneNational(meInfo.national);
                  }
                }}
              />
            ) : null}
            <PhoneField
              countryId={phoneCountryId}
              national={phoneNational}
              onCountryChange={setPhoneCountryId}
              onNationalChange={setPhoneNational}
            />
            <Field
              label="Persona de contacto *"
              value={draft.accessContact}
              onChangeText={(accessContact) => setDraft((prev) => ({ ...prev, accessContact }))}
              placeholder="Nombre del contacto"
              maxLength={ACCESS_CONTACT_MAX}
            />
            <Field
              label="Cargo *"
              value={draft.accessContactTitle}
              onChangeText={(accessContactTitle) =>
                setDraft((prev) => ({ ...prev, accessContactTitle }))
              }
              placeholder="Recepcionista"
              maxLength={ACCESS_CONTACT_TITLE_MAX}
            />
            <Field
              label="Observaciones *"
              value={draft.notes}
              onChangeText={(notes) => setDraft((prev) => ({ ...prev, notes }))}
              placeholder="Cómo llegar, piso, instrucciones…"
              maxLength={ACCESS_NOTES_MAX}
              multiline
            />
            {ready ? (
              <LocationPinControls
                key={isNew ? "nueva" : String(id)}
                ref={pinRef}
                mode="live"
                latitude={pin?.latitude}
                longitude={pin?.longitude}
                showError={pinAttempted}
                onChange={setPin}
                hint="Obligatoria. Mueve el mapa o usa tu ubicación; al guardar se toma el pin donde quede."
              />
            ) : null}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            title={busy ? "Guardando…" : isNew ? "Crear sede" : "Guardar cambios"}
            onPress={() => void save()}
            disabled={busy || !ready}
          />
        </>
      ) : (
        <View style={styles.equipBlock}>
          {equipment.length === 0 ? (
            <EmptyPanda sad title="No hay impresoras en esta sede" />
          ) : (
            equipment.map((row) => {
              const imageKey = firstImageKey(row);
              const brand = String(row.model_brand ?? "").trim();
              const name = String(row.model_name ?? row.model_id ?? "Impresora").trim();
              const title = String(row.model_title ?? "").trim();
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
                    router.push(
                      `/client/sedes/${encodeURIComponent(String(id))}/impresora/${encodeURIComponent(String(row.id))}`,
                    )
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
            })
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6 },
  backText: { ...type.labelMd, color: stitch.onSurface },
  title: { ...type.headlineMd, color: stitch.onSurface },
  tabs: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: stitch.surfaceContainer,
    borderRadius: radius.md,
    padding: 4,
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
  hint: { ...type.labelMd, color: stitch.secondary },
  form: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e6e6e6",
    borderRadius: radius.md,
    padding: 14,
    gap: 12,
  },
  field: { gap: 6 },
  label: { ...type.labelMd, color: stitch.secondary },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: stitch.onSurface,
  },
  inputMulti: { minHeight: 72, textAlignVertical: "top" },
  error: { ...type.labelMd, color: stitch.error, textAlign: "center" },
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
  equipTitle: { fontSize: 13, color: stitch.secondary },
  equipSerial: { fontSize: 13, color: stitch.secondary, fontWeight: "600" },
  equipSpecs: { fontSize: 13, lineHeight: 18, color: stitch.onSurface },
  equipMeta: { fontSize: 12, color: stitch.secondary },
  bulletList: { gap: 2 },
  bullet: { fontSize: 12, lineHeight: 16, color: stitch.onSurface },
  equipDesc: { fontSize: 12, lineHeight: 17, color: stitch.secondary },
});
