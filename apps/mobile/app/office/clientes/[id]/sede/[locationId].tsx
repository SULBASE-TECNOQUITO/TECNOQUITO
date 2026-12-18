import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  StyleSheet,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams, usePreventRemove } from "expo-router";
import {
  deleteEquipment,
  deleteLocation,
  loadCompany,
  loadGeo,
  loadModels,
  mediaObjectUrl,
  updateEquipment,
  updateLocation,
  type CompanyDetail,
  type CompanyEquipment,
  type GeoCanton,
  type GeoProvince,
} from "../../../../../src/api";
import {
  Badge,
  Card,
  Icon,
  OutlineButton,
  PrimaryButton,
  Screen,
  equipmentLabel,
  equipmentTone,
} from "../../../../../src/chrome";
import { mapsViewUrl, openMapsUrl, type Coords } from "../../../../../src/geo";
import { askDiscard, setLeaveGuard } from "../../../../../src/leave-guard";
import {
  LocationPinControls,
  type LocationPinControlsHandle,
} from "../../../../../src/location-pin-controls";
import { EmptyPanda } from "../../../../../src/empty-panda";
import { SentSuccessOverlay } from "../../../../../src/sent-success";
import { PrinterRentalForm } from "../../../../../src/printer-rental-form";
import { SelectMenu } from "../../../../../src/select-menu";
import { ACCESS_CONTACT_MAX, ACCESS_CONTACT_TITLE_MAX, ACCESS_NOTES_MAX } from "../../../../../src/location-limits";
import { readToken } from "../../../../../src/session";
import { cardShadow, radius, space, stitch, type } from "../../../../../src/theme";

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

type EqDraft = {
  modelId: string;
  serial: string;
  status: "operational" | "attention" | "down";
};

function locKey(draft: LocDraft) {
  return JSON.stringify({
    label: draft.label,
    address: draft.address,
    provinceId: draft.provinceId,
    cantonId: draft.cantonId,
    phone: draft.phone,
    accessContact: draft.accessContact,
    accessContactTitle: draft.accessContactTitle,
    notes: draft.notes,
    pin: draft.pin,
  });
}

function eqKey(draft: EqDraft) {
  return JSON.stringify(draft);
}

function firstModelImage(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0]) return parsed[0];
  } catch {
    return null;
  }
  return null;
}

function confirm(message: string): Promise<boolean> {
  if (typeof window !== "undefined" && typeof window.confirm === "function") {
    return Promise.resolve(window.confirm(message));
  }
  return new Promise((resolve) => {
    Alert.alert("Confirmar", message, [
      { text: "Cancelar", style: "cancel", onPress: () => resolve(false) },
      { text: "Sí", style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

export default function SedeDetalle() {
  const { id, locationId } = useLocalSearchParams<{ id: string; locationId: string }>();
  const pinRef = useRef<LocationPinControlsHandle>(null);
  const [leaveAllowed, setLeaveAllowed] = useState(false);
  const [detail, setDetail] = useState<CompanyDetail | null>(null);
  const [provinces, setProvinces] = useState<GeoProvince[]>([]);
  const [cantons, setCantons] = useState<GeoCanton[]>([]);
  const [models, setModels] = useState<{ id: string; label: string }[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedTitle, setSavedTitle] = useState("");
  const closeSaved = useCallback(() => setSavedTitle(""), []);
  const [accessOpen, setAccessOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState(false);
  const [pinAttempted, setPinAttempted] = useState(false);
  const [showEqForm, setShowEqForm] = useState(false);
  const [editingEqId, setEditingEqId] = useState<string | null>(null);
  const [editingInventoryManaged, setEditingInventoryManaged] = useState(false);
  const [locBaseline, setLocBaseline] = useState<string>("");
  const [eqBaseline, setEqBaseline] = useState<string>("");
  const [locDraft, setLocDraft] = useState<LocDraft>({
    label: "",
    address: "",
    provinceId: "",
    cantonId: "",
    phone: "",
    accessContact: "",
    accessContactTitle: "",
    notes: "",
    pin: null,
  });
  const [eqDraft, setEqDraft] = useState<EqDraft>({
    modelId: "",
    serial: "",
    status: "operational",
  });

  const reload = useCallback(async () => {
    const token = await readToken();
    if (!token || !id) return;
    setError("");
    try {
      const [company, geo, modelRows] = await Promise.all([
        loadCompany(token, id),
        loadGeo(token),
        loadModels(token),
      ]);
      setDetail(company);
      setProvinces(geo.provinces);
      setCantons(geo.cantons);
      setModels(
        modelRows.models.map((row) => ({
          id: String(row.id),
          label: `${row.brand ? `${String(row.brand)} ` : ""}${String(row.name ?? row.id)}`,
        })),
      );
      const loc = company.locations.find((item) => item.id === locationId);
      if (loc) {
        const hasPin =
          loc.latitude != null &&
          loc.longitude != null &&
          Number.isFinite(loc.latitude) &&
          Number.isFinite(loc.longitude);
        const next: LocDraft = {
          label: loc.label,
          address: loc.address,
          provinceId: loc.province_id,
          cantonId: loc.canton_id,
          phone: loc.phone ?? "",
          accessContact: loc.access_contact ?? "",
          accessContactTitle: loc.access_contact_title ?? "",
          notes: loc.notes ?? "",
          pin: hasPin ? { latitude: loc.latitude!, longitude: loc.longitude! } : null,
        };
        setLocDraft(next);
        setLocBaseline(locKey(next));
      }
    } catch (err) {
      setDetail(null);
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    }
  }, [id, locationId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const location = useMemo(
    () => detail?.locations.find((item) => item.id === locationId) ?? null,
    [detail?.locations, locationId],
  );

  const equipment = useMemo(
    () => (detail?.equipment ?? []).filter((eq) => eq.location_id === locationId),
    [detail?.equipment, locationId],
  );

  const cantonsForProvince = useMemo(
    () => cantons.filter((row) => row.province_id === locDraft.provinceId),
    [cantons, locDraft.provinceId],
  );

  const locDirty = editingLoc && locKey(locDraft) !== locBaseline;
  const eqDirty = showEqForm && eqKey(eqDraft) !== eqBaseline;
  const dirty = locDirty || eqDirty;

  const disablePrevention = usePreventRemove(dirty && !leaveAllowed, ({ repeat }) => {
    void askDiscard().then((ok) => {
      if (!ok) return;
      setLeaveAllowed(true);
      repeat();
    });
  });

  const canLeave = useCallback(async () => {
    if (leaveAllowed || !dirty) return true;
    return askDiscard();
  }, [dirty, leaveAllowed]);

  useEffect(() => {
    setLeaveGuard(async () => {
      const ok = await canLeave();
      if (!ok) return false;
      setLeaveAllowed(true);
      disablePrevention();
      router.replace("/office/clientes");
      return true;
    });
    return () => setLeaveGuard(null);
  }, [canLeave, disablePrevention]);

  async function goBack() {
    const ok = await canLeave();
    if (!ok) return;
    setLeaveAllowed(true);
    disablePrevention();
    if (id) router.replace(`/office/clientes/${id}`);
    else router.replace("/office/clientes");
  }

  async function cancelLocEdit() {
    if (locDirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    setEditingLoc(false);
    setPinAttempted(false);
    await reload();
  }

  async function cancelEqForm() {
    if (eqDirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    setShowEqForm(false);
    setEditingEqId(null);
    setEditingInventoryManaged(false);
  }

  async function saveLocation() {
    if (!locationId) return;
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
      await updateLocation(token, locationId, {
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
      setEditingLoc(false);
      setPinAttempted(false);
      await reload();
      setSavedTitle("Sede actualizada");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la sede");
    } finally {
      setSaving(false);
    }
  }

  async function removeLocation() {
    if (!location) return;
    if (!(await confirm(`¿Eliminar la sede “${location.label}”?`))) return;
    const token = await readToken();
    if (!token || !id) return;
    setError("");
    try {
      await deleteLocation(token, location.id);
      setLeaveAllowed(true);
      disablePrevention();
      router.replace(`/office/clientes/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar la sede");
    }
  }

  function startEditLocation() {
    setLocBaseline(locKey(locDraft));
    setEditingLoc(true);
    setShowEqForm(false);
  }

  function startEditEquipment(eq?: CompanyEquipment) {
    const next: EqDraft = eq
      ? {
          modelId: eq.model_id,
          serial: eq.serial,
          status: (eq.status as EqDraft["status"]) || "operational",
        }
      : { modelId: "", serial: "", status: "operational" };
    setEditingEqId(eq?.id ?? null);
    setEditingInventoryManaged(Boolean(eq?.inventory_managed));
    setEqDraft(next);
    setEqBaseline(eqKey(next));
    setShowEqForm(true);
    setEditingLoc(false);
  }

  async function saveEquipment() {
    if (!id || !locationId) return;
    const token = await readToken();
    if (!token) return;
    setSaving(true);
    setError("");
    try {
      const body = {
        locationId,
        modelId: eqDraft.modelId,
        serial: eqDraft.serial.trim(),
        status: eqDraft.status,
      };
      if (!editingEqId) return;
      await updateEquipment(token, editingEqId, body);
      setShowEqForm(false);
      setEditingEqId(null);
      setEditingInventoryManaged(false);
      setMessage("Impresora actualizada");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el equipo");
    } finally {
      setSaving(false);
    }
  }

  async function removeEquipment(eq: CompanyEquipment) {
    if (!(await confirm(`¿Eliminar el equipo serie ${eq.serial}?`))) return;
    const token = await readToken();
    if (!token) return;
    setError("");
    try {
      await deleteEquipment(token, eq.id);
      setMessage("Impresora eliminada");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el equipo");
    }
  }

  if (savedTitle) {
    return <SentSuccessOverlay title={savedTitle} subtitle={"La sede quedó guardada correctamente."} onDone={closeSaved} />;
  }

  if (showEqForm && !editingEqId && id && locationId) {
    return (
      <PrinterRentalForm
        scanFirst
        cancelToClients
        companyId={id}
        locationId={locationId}
        models={models}
        onCancel={() => setShowEqForm(false)}
        onSaved={() => {
          setShowEqForm(false);
          void reload();
        }}
      />
    );
  }

  return (
    <Screen>
      <Pressable onPress={() => void goBack()} style={styles.back}>
        <Icon name="arrow-back" size={20} color={stitch.secondary} />
        <Text style={styles.backText}>{detail?.company.name || "Cliente"}</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.ok}>{message}</Text> : null}
      {!location && !error ? <ActivityIndicator color={stitch.primaryContainer} /> : null}
      {!location && error ? <OutlineButton title="Volver" onPress={() => void goBack()} /> : null}

      {location ? (
        <>
          <Card style={styles.locationCard}>
            {editingLoc ? (
              <View style={styles.form}>
                <Text style={styles.section}>Editar sede</Text>
                <Text style={styles.label}>Nombre</Text>
                <TextInput value={locDraft.label} onChangeText={(label) => setLocDraft((d) => ({ ...d, label }))} style={styles.input} />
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
                <Text style={styles.label}>Teléfono</Text>
                <TextInput
                  value={locDraft.phone}
                  onChangeText={(phone) => setLocDraft((d) => ({ ...d, phone: phone.replace(/\D/g, "").slice(0, 10) }))}
                  style={styles.input}
                  keyboardType="phone-pad"
                />
                <Text style={styles.label}>Contacto de acceso</Text>
                <TextInput
                  value={locDraft.accessContact}
                  onChangeText={(accessContact) => setLocDraft((d) => ({ ...d, accessContact }))}
                  style={styles.input}
                  maxLength={ACCESS_CONTACT_MAX}
                  placeholder="Ej. Sarah Chen"
                  placeholderTextColor={stitch.secondary}
                />
                <Text style={styles.label}>Cargo del contacto</Text>
                <TextInput
                  value={locDraft.accessContactTitle}
                  onChangeText={(accessContactTitle) => setLocDraft((d) => ({ ...d, accessContactTitle }))}
                  style={styles.input}
                  maxLength={ACCESS_CONTACT_TITLE_MAX}
                  placeholder="Ej. Recepcionista"
                  placeholderTextColor={stitch.secondary}
                />
                <Text style={styles.label}>Instrucciones de acceso</Text>
                <TextInput
                  value={locDraft.notes}
                  onChangeText={(notes) => setLocDraft((d) => ({ ...d, notes }))}
                  style={[styles.input, styles.notesInput]}
                  multiline
                  maxLength={ACCESS_NOTES_MAX}
                  placeholder={"Una instrucción por línea"}
                  placeholderTextColor={stitch.secondary}
                />
                <LocationPinControls
                  key={`${location.id}-${editingLoc ? "edit" : "view"}`}
                  ref={pinRef}
                  latitude={locDraft.pin?.latitude}
                  longitude={locDraft.pin?.longitude}
                  showError={pinAttempted}
                  onChange={(pin) => setLocDraft((d) => ({ ...d, pin }))}
                />
                <View style={styles.rowActions}>
                  <OutlineButton title="Cancelar" onPress={() => void cancelLocEdit()} />
                  <PrimaryButton title={saving ? "Guardando…" : "Guardar"} onPress={() => void saveLocation()} disabled={saving} />
                </View>
              </View>
            ) : (
              <View style={styles.locationTop}>
                <Pressable
                  style={styles.locationMain}
                  onPress={() => setAccessOpen((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: accessOpen }}
                >
                  <View style={styles.locationIcon}>
                    <Icon name="business" size={18} color={stitch.onPrimaryContainer} />
                  </View>
                  <View style={styles.locationText}>
                    <Text style={styles.title} numberOfLines={1}>
                      {location.label}
                    </Text>
                    <Text style={styles.address} numberOfLines={1}>
                      {location.address}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[location.canton_name, location.province_name].filter(Boolean).join(", ")}
                      {location.phone ? ` · Tel. ${location.phone}` : ""}
                    </Text>
                    <Text style={styles.meta} numberOfLines={accessOpen ? undefined : 1}>
                      {location.access_contact
                        ? `Acceso: ${location.access_contact}${
                            location.access_contact_title ? ` · ${location.access_contact_title}` : ""
                          }`
                        : "Sin contacto de acceso"}
                    </Text>
                    {location.notes ? (
                      <Text style={styles.meta} numberOfLines={accessOpen ? undefined : 1}>
                        {location.notes}
                      </Text>
                    ) : accessOpen ? (
                      <Text style={styles.meta}>Sin instrucciones de acceso</Text>
                    ) : null}
                    {accessOpen && location.latitude != null && location.longitude != null ? (
                      <Pressable
                        onPress={() =>
                          void openMapsUrl(
                            mapsViewUrl({
                              latitude: location.latitude!,
                              longitude: location.longitude!,
                            }),
                          )
                        }
                      >
                        <Text style={styles.linkTiny}>Maps</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </Pressable>
                <View style={styles.iconActions}>
                  <Pressable
                    onPress={startEditLocation}
                    style={styles.iconBtn}
                    accessibilityLabel="Editar sede"
                  >
                    <Icon name="edit" size={18} color={stitch.secondary} />
                  </Pressable>
                  <Pressable
                    onPress={() => void removeLocation()}
                    style={styles.iconBtn}
                    accessibilityLabel="Eliminar sede"
                  >
                    <Icon name="delete-outline" size={18} color={stitch.error} />
                  </Pressable>
                </View>
              </View>
            )}
          </Card>

          <View style={styles.sectionRow}>
            <Text style={styles.section}>Impresoras</Text>
            <Pressable onPress={() => startEditEquipment()}>
              <Text style={styles.link}>+ Impresora</Text>
            </Pressable>
          </View>

          {showEqForm && editingEqId ? (
            <Card style={styles.form}>
              <Text style={styles.blockTitle}>Editar impresora</Text>
              {editingInventoryManaged ? (
                <>
                  <Text style={styles.label}>Modelo</Text>
                  <Text style={styles.readonly}>
                    {models.find((row) => row.id === eqDraft.modelId)?.label ?? eqDraft.modelId}
                  </Text>
                  <Text style={styles.label}>N/S</Text>
                  <Text style={styles.readonlySerial} selectable>{eqDraft.serial}</Text>
                  <Text style={styles.inventoryHint}>
                    Gestionado desde inventario. Si el N/S está mal, devuélvela en bodega y vuelve a asignar la máquina correcta.
                  </Text>
                </>
              ) : (
                <>
                  <SelectMenu
                    label="Modelo de impresora"
                    value={eqDraft.modelId}
                    options={models}
                    onChange={(modelId) => setEqDraft((d) => ({ ...d, modelId }))}
                    placeholder="Elegir impresora del catálogo"
                    maxHeight={240}
                  />
                  <Text style={styles.label}>Serie</Text>
                  <TextInput value={eqDraft.serial} onChangeText={(serial) => setEqDraft((d) => ({ ...d, serial }))} style={styles.input} />
                </>
              )}
              <SelectMenu
                label="Estado"
                value={eqDraft.status}
                options={[
                  { id: "operational", label: equipmentLabel("operational") },
                  { id: "attention", label: equipmentLabel("attention") },
                  { id: "down", label: equipmentLabel("down") },
                ]}
                onChange={(status) => setEqDraft((d) => ({ ...d, status: status as EqDraft["status"] }))}
                maxHeight={140}
              />
              <View style={styles.rowActions}>
                <OutlineButton title="Cancelar" onPress={() => void cancelEqForm()} />
                <PrimaryButton title={saving ? "Guardando…" : "Guardar impresora"} onPress={() => void saveEquipment()} disabled={saving} />
              </View>
            </Card>
          ) : null}

          {equipment.length === 0 ? (
            <EmptyPanda sad title="Aún no hay impresoras" />
          ) : (
            <View style={styles.listPanel}>
              <ScrollView style={styles.listScroll} nestedScrollEnabled showsVerticalScrollIndicator>
                {equipment.map((eq) => {
                  const thumb = firstModelImage(eq.model_image_keys_json);
                  return (
                    <View key={eq.id} style={styles.equipmentRow}>
                      {thumb ? (
                        <Image source={{ uri: mediaObjectUrl(thumb) }} style={styles.equipmentThumb} resizeMode="cover" />
                      ) : (
                        <View style={[styles.equipmentThumb, styles.equipmentPlaceholder]}>
                          <Icon name="print" size={22} color={stitch.secondary} />
                        </View>
                      )}
                      <View style={styles.equipmentText}>
                        <Text style={styles.eqName}>
                          {eq.model_brand ? `${eq.model_brand} ` : ""}
                          {eq.model_name || eq.model_id}
                        </Text>
                        <Text style={styles.meta}>Serie {eq.serial}</Text>
                        <Badge text={equipmentLabel(eq.status)} tone={equipmentTone(eq.status)} />
                      </View>
                      <View style={styles.iconActions}>
                        <Pressable onPress={() => startEditEquipment(eq)} style={styles.iconBtn}>
                          <Icon name="edit" size={18} color={stitch.secondary} />
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            router.push(
                              `/office/clientes/${id}/sede/${locationId}/impresora/${eq.id}`,
                            )
                          }
                          style={styles.iconBtn}
                          accessibilityLabel="Historial"
                        >
                          <Icon name="menu-book" size={18} color={stitch.secondary} />
                        </Pressable>
                        {eq.inventory_managed ? null : (
                          <Pressable onPress={() => void removeEquipment(eq)} style={styles.iconBtn}>
                            <Icon name="delete-outline" size={18} color={stitch.error} />
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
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
  locationCard: { gap: 6, paddingVertical: 8, paddingHorizontal: 10 },
  locationTop: { flexDirection: "row", gap: 4, alignItems: "flex-start" },
  locationMain: { flex: 1, flexDirection: "row", gap: 8, alignItems: "flex-start", minWidth: 0 },
  locationIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  locationText: { flex: 1, gap: 1, minWidth: 0 },
  title: {
    ...type.labelMd,
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "800",
    color: stitch.onSurface,
  },
  address: {
    ...type.labelMd,
    fontSize: 12,
    lineHeight: 16,
    color: stitch.onSurface,
    fontWeight: "600",
  },
  meta: {
    ...type.labelSm,
    fontSize: 11,
    lineHeight: 14,
    color: stitch.secondary,
  },
  linkTiny: {
    ...type.labelSm,
    fontSize: 11,
    lineHeight: 14,
    color: stitch.tertiary,
    fontWeight: "700",
    marginTop: 1,
  },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.sm },
  section: { ...type.headlineMd, color: stitch.onSurface },
  link: { ...type.labelMd, color: stitch.tertiary, fontWeight: "700" },
  danger: { ...type.labelMd, color: stitch.error, fontWeight: "700" },
  blockTitle: { ...type.headlineMd, fontSize: 16, color: stitch.onSurface },
  listPanel: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    overflow: "hidden",
    ...cardShadow,
  },
  listScroll: { maxHeight: 420 },
  equipmentRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitch.surfaceContainer,
  },
  equipmentThumb: { width: 52, height: 52, borderRadius: radius.sm, backgroundColor: stitch.surfaceContainerHigh },
  equipmentPlaceholder: { alignItems: "center", justifyContent: "center" },
  equipmentText: { flex: 1, gap: 4, minWidth: 0 },
  eqName: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700" },
  iconActions: { flexDirection: "row", gap: 4 },
  iconBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  form: { gap: 10 },
  label: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2 },
  readonly: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  readonlySerial: { ...type.headlineMd, color: stitch.onSurface, letterSpacing: 0.5 },
  inventoryHint: { ...type.bodyMd, color: stitch.secondary, lineHeight: 20 },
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
  rowActions: { flexDirection: "row", gap: 12, alignItems: "center", flexWrap: "wrap" },
});
