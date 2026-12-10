import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import {
  createLocation,
  loadCompany,
  loadGeo,
  mediaObjectUrl,
  updateCompany,
  updateCompanyAvatar,
  uploadContactImage,
  type CompanyDetail,
  type GeoCanton,
  type GeoProvince,
} from "../../../../src/api";
import { Badge, Card, EmptyBanner, Icon, OutlineButton, PrimaryButton, Screen } from "../../../../src/chrome";
import type { Coords } from "../../../../src/geo";
import { askDiscard, setLeaveGuard } from "../../../../src/leave-guard";
import {
  LocationPinControls,
  type LocationPinControlsHandle,
} from "../../../../src/location-pin-controls";
import {
  DEFAULT_PHONE_COUNTRY_ID,
  formatE164,
  joinPersonName,
  parseStoredPhone,
  splitPersonName,
  validateNationalPhone,
} from "../../../../src/phone-countries";
import { PhoneField } from "../../../../src/phone-field";
import { pickImageFile } from "../../../../src/pick-media";
import { SelectMenu } from "../../../../src/select-menu";
import { readToken } from "../../../../src/session";
import { cardShadow, radius, space, stitch, type } from "../../../../src/theme";

type CompanySnapshot = {
  name: string;
  companyType: "natural" | "juridica" | "";
  ruc: string;
  contactFirstName: string;
  contactLastName: string;
  email: string;
  phone: string;
};

type LocDraft = {
  label: string;
  address: string;
  provinceId: string;
  cantonId: string;
  phone: string;
  accessContact: string;
  accessContactTitle: string;
  notes: string;
  pin: Coords | null;
};

function formatRegisteredAt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-EC", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function companyTypeLabel(value: string | null | undefined) {
  if (value === "juridica") return "Persona jurídica";
  if (value === "natural") return "Persona natural";
  return "Cliente";
}

function emptyLoc(provinceId = "pichincha", cantonId = "quito"): LocDraft {
  return {
    label: "",
    address: "",
    provinceId,
    cantonId,
    phone: "",
    accessContact: "",
    accessContactTitle: "",
    notes: "",
    pin: null,
  };
}

export default function ClienteDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const pinRef = useRef<LocationPinControlsHandle>(null);
  const allowLeave = useRef(false);
  const [detail, setDetail] = useState<CompanyDetail | null>(null);
  const [provinces, setProvinces] = useState<GeoProvince[]>([]);
  const [cantons, setCantons] = useState<GeoCanton[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [editingCompany, setEditingCompany] = useState(false);
  const [companyBaseline, setCompanyBaseline] = useState<CompanySnapshot | null>(null);
  const [saving, setSaving] = useState(false);
  const [showLocForm, setShowLocForm] = useState(false);
  const [pinAttempted, setPinAttempted] = useState(false);
  const [locDraft, setLocDraft] = useState<LocDraft>(emptyLoc());

  const [name, setName] = useState("");
  const [companyType, setCompanyType] = useState<"natural" | "juridica" | "">("");
  const [ruc, setRuc] = useState("");
  const [contactFirstName, setContactFirstName] = useState("");
  const [contactLastName, setContactLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneCountryId, setPhoneCountryId] = useState(DEFAULT_PHONE_COUNTRY_ID);
  const [phoneNational, setPhoneNational] = useState("");

  function snapshotFromCompany(company: NonNullable<CompanyDetail["company"]>): CompanySnapshot {
    const parsed = parseStoredPhone(company.contact_phone);
    const contactSource =
      company.company_type === "natural"
        ? company.contact_name || company.name
        : company.contact_name || "";
    const parts = splitPersonName(contactSource);
    return {
      name: company.name,
      companyType: company.company_type ?? "",
      ruc: company.ruc ?? "",
      contactFirstName: parts.firstName,
      contactLastName: parts.lastName,
      email: company.contact_email ?? "",
      phone: formatE164(parsed.countryId, parsed.national) ?? company.contact_phone ?? "",
    };
  }

  function applyPhoneSnapshot(raw: string) {
    const parsed = parseStoredPhone(raw);
    setPhoneCountryId(parsed.countryId);
    setPhoneNational(parsed.national);
  }

  function applyCompanySnapshot(snap: CompanySnapshot) {
    setName(snap.name);
    setCompanyType(snap.companyType);
    setRuc(snap.ruc);
    setContactFirstName(snap.contactFirstName);
    setContactLastName(snap.contactLastName);
    setEmail(snap.email);
    applyPhoneSnapshot(snap.phone);
  }

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    setError("");
    try {
      const [company, geo] = await Promise.all([loadCompany(token, id), loadGeo(token)]);
      setDetail(company);
      setProvinces(geo.provinces);
      setCantons(geo.cantons);
      const snap = snapshotFromCompany(company.company);
      applyCompanySnapshot(snap);
      setCompanyBaseline(snap);
    } catch (err) {
      setDetail(null);
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const companyCurrent = useMemo<CompanySnapshot>(
    () => ({
      name,
      companyType,
      ruc,
      contactFirstName,
      contactLastName,
      email,
      phone: formatE164(phoneCountryId, phoneNational) ?? "",
    }),
    [name, companyType, ruc, contactFirstName, contactLastName, email, phoneCountryId, phoneNational],
  );

  const companyDirty =
    editingCompany &&
    companyBaseline != null &&
    JSON.stringify(companyCurrent) !== JSON.stringify(companyBaseline);

  const locDirty =
    showLocForm &&
    Boolean(
      locDraft.label.trim() ||
        locDraft.address.trim() ||
        locDraft.phone.trim() ||
        locDraft.notes.trim() ||
        locDraft.pin,
    );

  const dirty = companyDirty || locDirty;

  const canLeave = useCallback(async () => {
    if (allowLeave.current || !dirty) return true;
    return askDiscard();
  }, [dirty]);

  useEffect(() => {
    setLeaveGuard(async () => {
      const ok = await canLeave();
      if (!ok) return false;
      allowLeave.current = true;
      router.replace("/office/clientes");
      return true;
    });
    return () => setLeaveGuard(null);
  }, [canLeave]);

  useEffect(() => {
    const unsub = navigation.addListener("beforeRemove", (event) => {
      if (allowLeave.current || !dirty) return;
      event.preventDefault();
      void askDiscard().then((ok) => {
        if (!ok) return;
        allowLeave.current = true;
        navigation.dispatch(event.data.action);
      });
    });
    return unsub;
  }, [navigation, dirty]);

  async function goClientes() {
    const ok = await canLeave();
    if (!ok) return;
    allowLeave.current = true;
    router.replace("/office/clientes");
  }

  async function cancelCompanyEdit() {
    if (companyDirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    if (companyBaseline) applyCompanySnapshot(companyBaseline);
    setEditingCompany(false);
  }

  async function cancelLocForm() {
    if (locDirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    setShowLocForm(false);
    setPinAttempted(false);
  }

  const cantonsForProvince = useMemo(
    () => cantons.filter((row) => row.province_id === locDraft.provinceId),
    [cantons, locDraft.provinceId],
  );

  const equipmentCount = useCallback(
    (locationId: string) => (detail?.equipment ?? []).filter((eq) => eq.location_id === locationId).length,
    [detail?.equipment],
  );

  async function changeAvatar() {
    const company = detail?.company;
    if (!company?.contact_user_id) {
      setError("Invita un contacto a la empresa antes de subir la foto");
      return;
    }
    const file = await pickImageFile();
    if (!file) return;
    const token = await readToken();
    if (!token) return;
    setUploading(true);
    setError("");
    try {
      const key = await uploadContactImage(token, company.contact_user_id, file, file.type || "image/jpeg");
      await updateCompanyAvatar(token, company.id, key);
      setMessage("Foto actualizada");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar la foto");
    } finally {
      setUploading(false);
    }
  }

  async function saveCompany() {
    if (!detail) return;
    const token = await readToken();
    if (!token) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const phoneError = validateNationalPhone(phoneCountryId, phoneNational);
      if (phoneError) {
        setError(phoneError);
        setSaving(false);
        return;
      }
      const e164 = formatE164(phoneCountryId, phoneNational);
      if (!e164) {
        setError("Teléfono no válido");
        setSaving(false);
        return;
      }
      if (!contactFirstName.trim() || !contactLastName.trim()) {
        setError(
          companyType === "juridica"
            ? "Ingresa nombre y apellido del contacto"
            : "Ingresa nombre y apellido",
        );
        setSaving(false);
        return;
      }
      const personFull = joinPersonName(contactFirstName, contactLastName);
      if (companyType === "juridica" && !name.trim()) {
        setError("Ingresa la razón social");
        setSaving(false);
        return;
      }
      await updateCompany(token, detail.company.id, {
        name: companyType === "natural" ? personFull : name.trim(),
        companyType: companyType || null,
        ruc: ruc.replace(/\D/g, "") || null,
        contactName: personFull,
        email: email.trim(),
        phone: e164,
      });
      setEditingCompany(false);
      setMessage("Cliente actualizado");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  function startEditCompany() {
    if (detail?.company) setCompanyBaseline(snapshotFromCompany(detail.company));
    setEditingCompany(true);
  }

  function startAddLocation() {
    setLocDraft(emptyLoc(provinces[0]?.id ?? "pichincha", cantons[0]?.id ?? "quito"));
    setPinAttempted(false);
    setShowLocForm(true);
  }

  async function saveLocation() {
    if (!detail) return;
    const token = await readToken();
    if (!token) return;
    setPinAttempted(true);
    const ensured = pinRef.current?.ensureSelected() ?? locDraft.pin;
    if (!ensured || !Number.isFinite(ensured.latitude) || !Number.isFinite(ensured.longitude)) {
      setError("Selecciona el punto en el mapa");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await createLocation(token, detail.company.id, {
        label: locDraft.label.trim(),
        address: locDraft.address.trim(),
        provinceId: locDraft.provinceId,
        cantonId: locDraft.cantonId,
        phone: locDraft.phone.replace(/\D/g, "") || null,
        accessContact: locDraft.accessContact.trim() || null,
        accessContactTitle: locDraft.accessContactTitle.trim() || null,
        notes: locDraft.notes.trim() || null,
        latitude: ensured.latitude,
        longitude: ensured.longitude,
      });
      setShowLocForm(false);
      setPinAttempted(false);
      setMessage("Sede creada");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la sede");
    } finally {
      setSaving(false);
    }
  }

  const company = detail?.company;

  return (
    <Screen>
      <Pressable onPress={() => void goClientes()} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>Clientes</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.ok}>{message}</Text> : null}
      {!company && !error ? <ActivityIndicator color={stitch.primaryContainer} /> : null}
      {!company && error ? <OutlineButton title="Volver" onPress={() => void goClientes()} /> : null}

      {company ? (
        <>
          <Card style={styles.headerCard}>
            <View style={styles.headerTop}>
              <Pressable onPress={() => void changeAvatar()} disabled={uploading} style={({ pressed }) => pressed && { opacity: 0.88 }}>
                <View>
                  {company.contact_image ? (
                    <Image source={{ uri: mediaObjectUrl(company.contact_image) }} style={styles.avatar} resizeMode="cover" />
                  ) : (
                    <View style={[styles.avatar, styles.avatarPlaceholder]}>
                      <Icon name="person" size={36} color={stitch.secondary} />
                    </View>
                  )}
                  <View style={styles.cameraBadge}>
                    {uploading ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="photo-camera" size={14} color="#fff" />}
                  </View>
                </View>
              </Pressable>
              <View style={styles.headerText}>
                <Text style={styles.title}>{company.name}</Text>
                <Badge text={companyTypeLabel(company.company_type)} tone="type" />
                <Text style={styles.meta}>Registrado {formatRegisteredAt(company.created_at)}</Text>
              </View>
            </View>

            {editingCompany ? (
              <View style={styles.form}>
                <SelectMenu
                  label="Tipo"
                  value={companyType}
                  options={[
                    { id: "natural", label: "Persona natural" },
                    { id: "juridica", label: "Persona jurídica" },
                  ]}
                  onChange={(value) => setCompanyType(value as "natural" | "juridica")}
                  maxHeight={120}
                />
                {companyType === "juridica" ? (
                  <>
                    <Text style={styles.label}>Razón social</Text>
                    <TextInput value={name} onChangeText={setName} style={styles.input} autoCapitalize="words" />
                  </>
                ) : null}
                <Text style={styles.label}>
                  {companyType === "juridica" ? "Nombre del contacto" : "Nombre"}
                </Text>
                <TextInput
                  value={contactFirstName}
                  onChangeText={setContactFirstName}
                  style={styles.input}
                  placeholder="Nombre"
                  placeholderTextColor={stitch.secondary}
                  autoCapitalize="words"
                />
                <Text style={styles.label}>
                  {companyType === "juridica" ? "Apellido del contacto" : "Apellido"}
                </Text>
                <TextInput
                  value={contactLastName}
                  onChangeText={setContactLastName}
                  style={styles.input}
                  placeholder="Apellido"
                  placeholderTextColor={stitch.secondary}
                  autoCapitalize="words"
                />
                <Text style={styles.label}>{companyType === "juridica" ? "RUC" : "Cédula"}</Text>
                <TextInput
                  value={ruc}
                  onChangeText={(v) => setRuc(v.replace(/\D/g, "").slice(0, companyType === "juridica" ? 13 : 10))}
                  style={styles.input}
                  keyboardType="number-pad"
                />
                <Text style={styles.label}>Correo</Text>
                <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" style={styles.input} />
                <PhoneField
                  countryId={phoneCountryId}
                  national={phoneNational}
                  onCountryChange={setPhoneCountryId}
                  onNationalChange={setPhoneNational}
                />
                <View style={styles.rowActions}>
                  <OutlineButton title="Cancelar" onPress={() => void cancelCompanyEdit()} />
                  <PrimaryButton title={saving ? "Guardando…" : "Guardar"} onPress={() => void saveCompany()} disabled={saving} />
                </View>
              </View>
            ) : (
              <>
                <View style={styles.metaGrid}>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>RUC / Cédula</Text>
                    <Text style={styles.metaValue}>{company.ruc || "—"}</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>Contacto</Text>
                    <Text style={styles.metaValue}>{company.contact_name || "—"}</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>Correo</Text>
                    <Text style={styles.metaValue}>{company.contact_email || "—"}</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>Teléfono</Text>
                    <Text style={styles.metaValue}>{company.contact_phone || "—"}</Text>
                  </View>
                </View>
                <OutlineButton title="Editar cliente" onPress={startEditCompany} />
              </>
            )}
          </Card>

          <View style={styles.sectionRow}>
            <Text style={styles.section}>Sedes</Text>
            <Pressable onPress={startAddLocation}>
              <Text style={styles.link}>+ Sede</Text>
            </Pressable>
          </View>

          {showLocForm ? (
            <Card style={styles.form}>
              <Text style={styles.blockTitle}>Nueva sede</Text>
              <Text style={styles.label}>Nombre</Text>
              <TextInput
                value={locDraft.label}
                onChangeText={(label) => setLocDraft((d) => ({ ...d, label }))}
                style={styles.input}
                placeholder="Oficina principal"
                placeholderTextColor={stitch.secondary}
              />
              <Text style={styles.label}>Dirección</Text>
              <TextInput value={locDraft.address} onChangeText={(address) => setLocDraft((d) => ({ ...d, address }))} style={styles.input} />
              <SelectMenu
                label="Provincia"
                value={locDraft.provinceId}
                options={provinces.map((p) => ({ id: p.id, label: p.name }))}
                onChange={(provinceId) => {
                  const first = cantons.find((c) => c.province_id === provinceId);
                  setLocDraft((d) => ({ ...d, provinceId, cantonId: first?.id ?? "" }));
                }}
              />
              <SelectMenu
                label="Cantón"
                value={locDraft.cantonId}
                options={cantonsForProvince.map((c) => ({ id: c.id, label: c.name }))}
                onChange={(cantonId) => setLocDraft((d) => ({ ...d, cantonId }))}
              />
              <Text style={styles.label}>Teléfono sede</Text>
              <TextInput
                value={locDraft.phone}
                onChangeText={(phoneValue) => setLocDraft((d) => ({ ...d, phone: phoneValue.replace(/\D/g, "").slice(0, 10) }))}
                style={styles.input}
                keyboardType="phone-pad"
              />
              <Text style={styles.label}>Contacto de acceso</Text>
              <TextInput
                value={locDraft.accessContact}
                onChangeText={(accessContact) => setLocDraft((d) => ({ ...d, accessContact }))}
                style={styles.input}
                placeholder="Ej. Sarah Chen"
                placeholderTextColor={stitch.secondary}
              />
              <Text style={styles.label}>Cargo del contacto</Text>
              <TextInput
                value={locDraft.accessContactTitle}
                onChangeText={(accessContactTitle) => setLocDraft((d) => ({ ...d, accessContactTitle }))}
                style={styles.input}
                placeholder="Ej. Recepcionista"
                placeholderTextColor={stitch.secondary}
              />
              <Text style={styles.label}>Instrucciones de acceso</Text>
              <TextInput
                value={locDraft.notes}
                onChangeText={(notes) => setLocDraft((d) => ({ ...d, notes }))}
                style={[styles.input, styles.notesInput]}
                multiline
                placeholder={"Una instrucción por línea\nEj. Entrar por recepción principal."}
                placeholderTextColor={stitch.secondary}
              />
              <LocationPinControls
                ref={pinRef}
                latitude={locDraft.pin?.latitude}
                longitude={locDraft.pin?.longitude}
                showError={pinAttempted}
                onChange={(pin) => setLocDraft((d) => ({ ...d, pin }))}
              />
              <View style={styles.rowActions}>
                <OutlineButton title="Cancelar" onPress={() => void cancelLocForm()} />
                <PrimaryButton title={saving ? "Guardando…" : "Guardar sede"} onPress={() => void saveLocation()} disabled={saving} />
              </View>
            </Card>
          ) : null}

          {(detail?.locations.length ?? 0) === 0 ? (
            <EmptyBanner message="Sin sedes. Crea una sede para poder asignar impresoras." icon="location-off" />
          ) : (
            <View style={styles.sedeButtons}>
              {detail?.locations.map((loc) => {
                const count = equipmentCount(loc.id);
                return (
                  <Pressable
                    key={loc.id}
                    onPress={() => router.push(`/office/clientes/${company.id}/sede/${loc.id}`)}
                    style={({ pressed }) => [styles.sedeBtn, pressed && styles.sedeBtnPressed]}
                  >
                    <View style={styles.sedeBtnIcon}>
                      <Icon name="business" size={22} color={stitch.onPrimaryContainer} />
                    </View>
                    <View style={styles.sedeBtnText}>
                      <Text style={styles.sedeBtnTitle} numberOfLines={1}>
                        {loc.label}
                      </Text>
                      <Text style={styles.sedeBtnMeta} numberOfLines={1}>
                        {count === 0 ? "Sin impresoras" : `${count} impresora${count === 1 ? "" : "s"}`}
                      </Text>
                    </View>
                    <Icon name="chevron-right" size={22} color={stitch.secondary} />
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backText: { ...type.labelMd, color: stitch.secondary },
  error: { color: stitch.primary, fontWeight: "600" },
  ok: { color: stitch.successText, fontWeight: "600" },
  headerCard: { gap: 16 },
  headerTop: { flexDirection: "row", gap: 14, alignItems: "center" },
  headerText: { flex: 1, gap: 8, minWidth: 0 },
  title: { ...type.headlineLg, color: stitch.onSurface },
  meta: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: stitch.surfaceContainerHigh },
  avatarPlaceholder: { alignItems: "center", justifyContent: "center" },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: stitch.surfaceContainerLowest,
  },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  metaItem: { width: "47%", gap: 2, minWidth: 120 },
  metaLabel: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2 },
  metaValue: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.sm },
  section: { ...type.headlineMd, color: stitch.onSurface },
  link: { ...type.labelMd, color: stitch.tertiary, fontWeight: "700" },
  blockTitle: { ...type.headlineMd, fontSize: 16, color: stitch.onSurface },
  sedeButtons: { gap: 10 },
  sedeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    paddingHorizontal: 14,
    paddingVertical: 14,
    ...cardShadow,
  },
  sedeBtnPressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  sedeBtnIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  sedeBtnText: { flex: 1, gap: 2, minWidth: 0 },
  sedeBtnTitle: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  sedeBtnMeta: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0 },
  form: { gap: 10 },
  label: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2 },
  input: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    ...type.bodyMd,
    color: stitch.onSurface,
    outlineStyle: "none",
  } as never,
  notesInput: { minHeight: 96, textAlignVertical: "top" },
  rowActions: { flexDirection: "row", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" },
});
