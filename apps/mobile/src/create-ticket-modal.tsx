import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  createTicket,
  loadCompanies,
  loadCompany,
  type CompanyEquipment,
  type CompanyListItem,
  type CompanyLocation,
} from "./api";
import { Icon, OutlineButton, PrimaryButton } from "./chrome";
import { SelectMenu } from "./select-menu";
import { readToken } from "./session";
import { radius, space, stitch, type } from "./theme";

type DayOption = { id: string; label: string };

const TYPE_OPTIONS: { id: "corrective" | "preventive" | "supplies"; label: string }[] = [
  { id: "corrective", label: "Correctivo" },
  { id: "preventive", label: "Preventivo" },
  { id: "supplies", label: "Suministros" },
];

export function CreateTicketModal({
  visible,
  dayOptions,
  defaultDay,
  onClose,
  onCreated,
}: {
  visible: boolean;
  dayOptions: DayOption[];
  defaultDay: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [companies, setCompanies] = useState<CompanyListItem[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [clientQuery, setClientQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [locations, setLocations] = useState<CompanyLocation[]>([]);
  const [equipment, setEquipment] = useState<CompanyEquipment[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [locationId, setLocationId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [ticketType, setTicketType] = useState<"corrective" | "preventive" | "supplies">("corrective");
  const [dayKey, setDayKey] = useState(defaultDay);
  const [urgency, setUrgency] = useState<"normal" | "urgent">("normal");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    setDayKey(defaultDay);
    setTicketType("corrective");
    setUrgency("normal");
    setNotes("");
    setError("");
    setClientQuery("");
    setSubmittedQuery("");
    setCompanyId("");
    setLocationId("");
    setEquipmentId("");
    setLocations([]);
    setEquipment([]);

    let cancelled = false;
    setLoadingCompanies(true);
    void (async () => {
      try {
        const token = await readToken();
        if (!token || cancelled) return;
        const res = await loadCompanies(token);
        if (cancelled) return;
        setCompanies(
          res.items.slice().sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" })),
        );
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudieron cargar clientes");
      } finally {
        if (!cancelled) setLoadingCompanies(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, defaultDay]);

  useEffect(() => {
    if (!companyId) {
      setLocations([]);
      setEquipment([]);
      setLocationId("");
      setEquipmentId("");
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setLocationId("");
    setEquipmentId("");
    void (async () => {
      try {
        const token = await readToken();
        if (!token || cancelled) return;
        const detail = await loadCompany(token, companyId);
        if (cancelled) return;
        setLocations(detail.locations);
        setEquipment(detail.equipment);
        if (detail.locations.length === 1) {
          const onlyLoc = detail.locations[0]!.id;
          setLocationId(onlyLoc);
          const locEq = detail.equipment.filter((e) => e.location_id === onlyLoc);
          if (locEq.length === 1) setEquipmentId(locEq[0]!.id);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudo cargar el cliente");
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === companyId) ?? null,
    [companies, companyId],
  );

  const filteredCompanies = useMemo(() => {
    const q = submittedQuery.trim().toLowerCase();
    if (!q) return [];
    return companies
      .filter((c) => {
        const hay = `${c.name} ${c.ruc ?? ""} ${c.email ?? ""}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 30);
  }, [companies, submittedQuery]);

  const locationOptions = useMemo(
    () => locations.map((l) => ({ id: l.id, label: l.label || l.address || "Sede" })),
    [locations],
  );

  const filteredEquipment = useMemo(() => {
    if (!locationId) return equipment;
    return equipment.filter((e) => !e.location_id || e.location_id === locationId);
  }, [equipment, locationId]);

  const equipmentOptions = useMemo(
    () =>
      filteredEquipment.map((e) => ({
        id: e.id,
        label: [e.model_name || e.brand || "Impresora", e.serial ? `N/S ${e.serial}` : ""]
          .filter(Boolean)
          .join(" · "),
      })),
    [filteredEquipment],
  );

  function onChangeLocation(nextLocId: string) {
    setLocationId(nextLocId);
    const locEq = equipment.filter((e) => !e.location_id || e.location_id === nextLocId);
    setEquipmentId(locEq.length === 1 ? locEq[0]!.id : "");
  }

  async function submit() {
    if (!companyId || !locationId || !equipmentId) {
      setError("Selecciona cliente, sede e impresora.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) return;
      await createTicket(token, {
        companyId,
        locationId,
        equipmentId,
        type: ticketType,
        urgency,
        notes: notes.trim() || null,
        scheduledAt: dayKey ? `${dayKey}T09:00:00` : null,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el ticket");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>Nuevo ticket</Text>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <Icon name="close" size={22} color={stitch.onSurface} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.field}>
              <Text style={styles.label}>Cliente</Text>
              {loadingCompanies ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={stitch.primary} />
                  <Text style={styles.loadingText}>Cargando clientes…</Text>
                </View>
              ) : selectedCompany ? (
                <View style={styles.selectedClient}>
                  <Text style={styles.selectedClientName} numberOfLines={1}>
                    {selectedCompany.name}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setCompanyId("");
                      setClientQuery("");
                      setSubmittedQuery("");
                    }}
                    hitSlop={8}
                    style={styles.changeClientBtn}
                  >
                    <Text style={styles.changeClientText}>Cambiar</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <View style={styles.searchWrap}>
                    <Pressable
                      onPress={() => setSubmittedQuery(clientQuery.trim())}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Buscar cliente"
                    >
                      <Icon name="search" size={18} color={stitch.secondary} />
                    </Pressable>
                    <TextInput
                      value={clientQuery}
                      onChangeText={(text) => {
                        setClientQuery(text);
                        if (!text.trim()) setSubmittedQuery("");
                      }}
                      onSubmitEditing={() => setSubmittedQuery(clientQuery.trim())}
                      returnKeyType="search"
                      placeholder="Buscar por nombre, RUC o correo y presiona Enter…"
                      placeholderTextColor={stitch.secondary}
                      style={styles.searchInput}
                    />
                    {clientQuery ? (
                      <Pressable
                        onPress={() => {
                          setClientQuery("");
                          setSubmittedQuery("");
                        }}
                        hitSlop={8}
                      >
                        <Icon name="close" size={16} color={stitch.secondary} />
                      </Pressable>
                    ) : null}
                  </View>
                  {submittedQuery.trim() ? (
                    <ScrollView
                      style={styles.clientList}
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                    >
                      {filteredCompanies.length === 0 ? (
                        <Text style={styles.emptySearch}>Sin coincidencias</Text>
                      ) : (
                        filteredCompanies.map((c) => (
                          <Pressable
                            key={c.id}
                            onPress={() => {
                              setCompanyId(c.id);
                              setClientQuery("");
                              setSubmittedQuery("");
                            }}
                            style={({ pressed }) => [
                              styles.clientRow,
                              pressed && { backgroundColor: stitch.surfaceContainerLow },
                            ]}
                          >
                            <Text style={styles.clientRowName} numberOfLines={1}>
                              {c.name}
                            </Text>
                            {c.ruc ? (
                              <Text style={styles.clientRowMeta} numberOfLines={1}>
                                {c.ruc}
                              </Text>
                            ) : null}
                          </Pressable>
                        ))
                      )}
                    </ScrollView>
                  ) : null}
                </>
              )}
            </View>

            {loadingDetail ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={stitch.primary} />
                <Text style={styles.loadingText}>Cargando sedes e impresoras…</Text>
              </View>
            ) : companyId ? (
              <>
                <SelectMenu
                  label="Sede"
                  value={locationId}
                  options={locationOptions}
                  placeholder={locationOptions.length ? "Elegir sede" : "Sin sedes registradas"}
                  onChange={onChangeLocation}
                />
                <SelectMenu
                  label="Impresora"
                  value={equipmentId}
                  options={equipmentOptions}
                  placeholder={equipmentOptions.length ? "Elegir impresora" : "Sin impresoras en esta sede"}
                  onChange={setEquipmentId}
                />
              </>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Tipo de servicio</Text>
              <View style={styles.chips}>
                {TYPE_OPTIONS.map((opt) => {
                  const active = ticketType === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setTicketType(opt.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <SelectMenu
              label="Día"
              value={dayKey}
              options={dayOptions}
              placeholder="Elegir día"
              onChange={setDayKey}
            />

            <View style={styles.field}>
              <Text style={styles.label}>Prioridad</Text>
              <View style={styles.chips}>
                <Pressable
                  onPress={() => setUrgency("normal")}
                  style={[styles.chip, urgency === "normal" && styles.chipActive]}
                >
                  <Text style={[styles.chipText, urgency === "normal" && styles.chipTextActive]}>
                    Normal
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setUrgency("urgent")}
                  style={[styles.chip, urgency === "urgent" && styles.chipActive]}
                >
                  <Text style={[styles.chipText, urgency === "urgent" && styles.chipTextActive]}>
                    Prioritario
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Descripción</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder="Describe el problema o requerimiento"
                placeholderTextColor={stitch.secondary}
                style={styles.input}
              />
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <PrimaryButton
                title={busy ? "Creando…" : "Crear ticket"}
                icon="add"
                disabled={busy || !companyId || !locationId || !equipmentId}
                onPress={() => void submit()}
              />
              <OutlineButton title="Cancelar" onPress={onClose} disabled={busy} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: space.md,
  },
  sheet: {
    backgroundColor: stitch.background,
    borderRadius: radius.lg,
    maxHeight: "90%",
    overflow: "hidden",
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: stitch.outlineVariant,
  },
  title: { ...type.headlineMd, color: stitch.onSurface },
  closeBtn: { padding: 4 },
  scroll: { flexGrow: 0 },
  body: { padding: space.md, gap: space.sm },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  loadingText: { ...type.bodySm, color: stitch.secondary },
  field: { gap: 6 },
  label: { ...type.labelSm, color: stitch.secondary, fontWeight: "700" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    color: stitch.onSurface,
    ...type.bodyMd,
  },
  clientList: {
    maxHeight: 160,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  clientRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: stitch.outlineVariant,
  },
  clientRowName: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  clientRowMeta: { ...type.bodySm, color: stitch.secondary },
  emptySearch: { ...type.bodySm, color: stitch.secondary, padding: 12, textAlign: "center" },
  selectedClient: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderWidth: 1,
    borderColor: stitch.primary,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  selectedClientName: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "700", flex: 1 },
  changeClientBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  changeClientText: { ...type.labelSm, color: stitch.primary, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  chipActive: {
    borderColor: stitch.primary,
    backgroundColor: stitch.primary,
  },
  chipText: { ...type.labelMd, color: stitch.onSurface },
  chipTextActive: { color: "#fff", fontWeight: "700" },
  input: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    padding: space.sm,
    backgroundColor: stitch.surfaceContainerLowest,
    color: stitch.onSurface,
    textAlignVertical: "top",
    ...type.bodyMd,
  },
  error: { ...type.bodySm, color: stitch.primary },
  actions: { gap: space.xs, marginTop: space.xs },
});
