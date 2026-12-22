import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import {
  createTicket,
  loadEquipmentHistory,
  loadList,
  loadModels,
  mediaObjectUrl,
  setTicketRequestPhotos,
  uploadTicketRequestPhoto,
  type EquipmentActiveTicket,
  type Row,
} from "../../src/api";
import { pickPhotos, photoPreviewUri, releasePhotoPreview, type PickedPhoto } from "../../src/pick-media";
import {
  Badge,
  Card,
  EmptyBanner,
  Icon,
  OutlineButton,
  PrimaryButton,
  Screen,
  useStitchTabOptions,
} from "../../src/chrome";
import { LocationMapPicker } from "../../src/location-map-picker";
import { formatE164, parseStoredPhone } from "../../src/phone-countries";
import { SelectMenu } from "../../src/select-menu";
import { readToken } from "../../src/session";
import { ConfirmActionButton } from "../../src/confirm-action-button";
import { cardShadow, radius, space, stitch, type } from "../../src/theme";

type Step = "sede" | "equipo" | "form" | "resumen" | "exito";
type ServiceKind = "preventive" | "corrective" | "supplies";
type LocalPhoto = PickedPhoto & { id: string; preview: string };

const WORK_HOURS = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
const SUCCESS = "#9fd6a1";
const SUCCESS_HOLD_MS = 3800;

function firstImageKey(row: Row | null): string | null {
  if (!row) return null;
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

function NativeDateInput({
  value,
  onChange,
  min,
}: {
  value: string;
  onChange: (next: string) => void;
  min?: string;
}) {
  if (Platform.OS === "web") {
    return createElement("input", {
      type: "date",
      value,
      min,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      style: {
        width: "100%",
        boxSizing: "border-box",
        backgroundColor: "#fff",
        borderWidth: 1,
        borderStyle: "solid",
        borderColor: "rgba(183,0,12,0.14)",
        borderRadius: 12,
        paddingTop: 12,
        paddingBottom: 12,
        paddingLeft: 14,
        paddingRight: 14,
        fontSize: 16,
        lineHeight: "22px",
        color: stitch.onSurface,
        fontFamily: "inherit",
        minHeight: 48,
      },
    });
  }

  return (
    <TextInput
      style={styles.input}
      value={value}
      onChangeText={onChange}
      placeholder="AAAA-MM-DD"
      placeholderTextColor={stitch.secondary}
      keyboardType="numbers-and-punctuation"
    />
  );
}

function todayLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function availableHoursForDate(dateStr: string): string[] {
  if (dateStr !== todayLocal()) return WORK_HOURS;
  const now = Date.now();
  return WORK_HOURS.filter((slot) => {
    const [h, m] = slot.split(":").map(Number);
    const at = new Date();
    at.setHours(h ?? 0, m ?? 0, 0, 0);
    return at.getTime() > now;
  });
}

function formatGuideDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("es-EC", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function kindLabel(kind: ServiceKind) {
  if (kind === "supplies") return "Insumos";
  if (kind === "preventive") return "Mantenimiento preventivo";
  return "Mantenimiento correctivo";
}

function textOrDash(raw: unknown): string {
  const value = raw == null ? "" : String(raw).trim();
  return value || "—";
}

function displayPhone(raw: unknown): string {
  const value = raw == null ? "" : String(raw).trim();
  if (!value) return "—";
  const parsed = parseStoredPhone(value);
  return formatE164(parsed.countryId, parsed.national) || value;
}

function confirmCancelPedido(): Promise<boolean> {
  const message = "¿Está seguro de cancelar? Se perderá su pedido.";
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return Promise.resolve(window.confirm(message));
  }
  return new Promise((resolve) => {
    Alert.alert("Cancelar solicitud", message, [
      { text: "No", style: "cancel", onPress: () => resolve(false) },
      { text: "Sí, cancelar", style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

export default function Servicios() {
  const params = useLocalSearchParams<{ equipmentId?: string; locationId?: string }>();
  const navigation = useNavigation();
  const { tabBarStyle: defaultTabBar } = useStitchTabOptions();
  const [step, setStep] = useState<Step>("sede");
  const [locations, setLocations] = useState<Row[]>([]);
  const [equipment, setEquipment] = useState<Row[]>([]);
  const [models, setModels] = useState<Record<string, string>>({});
  const [locationId, setLocationId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [lockedSelection, setLockedSelection] = useState(false);
  const [kind, setKind] = useState<ServiceKind>("corrective");
  const [notes, setNotes] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactTitle, setContactTitle] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactNotes, setContactNotes] = useState("");
  const [immediateShip, setImmediateShip] = useState(false);
  const [preferredDate, setPreferredDate] = useState(todayLocal());
  const [preferredTime, setPreferredTime] = useState("");
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; number: string } | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [activeTicket, setActiveTicket] = useState<EquipmentActiveTicket | null>(null);
  const [checkingActive, setCheckingActive] = useState(false);
  const scale = useRef(new Animated.Value(0.4)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(0)).current;
  const content = useRef(new Animated.Value(0)).current;
  const checkScale = check.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const stepOpacity = useRef(new Animated.Value(1)).current;
  const stepSlide = useRef(new Animated.Value(0)).current;
  const stepDir = useRef<1 | -1>(1);

  function goStep(next: Step, dir: 1 | -1 = 1) {
    setError("");
    stepDir.current = dir;
    setStep(next);
  }

  useEffect(() => {
    if (step === "exito") return;
    const fromX = stepDir.current === 1 ? 36 : -36;
    stepOpacity.setValue(0);
    stepSlide.setValue(fromX);
    Animated.parallel([
      Animated.timing(stepOpacity, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(stepSlide, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [step, stepOpacity, stepSlide]);

  function setTabBarHidden(hidden: boolean) {
    const hiddenStyle = {
      display: "none" as const,
      height: 0,
      overflow: "hidden" as const,
      opacity: 0,
      position: "absolute" as const,
    };
    type NavLike = { getParent?: () => NavLike | undefined; setOptions?: (o: object) => void };
    let nav: NavLike | null = navigation as unknown as NavLike;
    for (let i = 0; i < 4 && nav; i++) {
      nav.setOptions?.({ tabBarStyle: hidden ? hiddenStyle : defaultTabBar });
      nav = typeof nav.getParent === "function" ? nav.getParent() ?? null : null;
    }
  }

  function leaveWizard() {
    if (router.canGoBack()) router.back();
    else router.replace("/client");
  }

  function handleBack() {
    if (step === "sede") {
      leaveWizard();
      return;
    }
    if (step === "equipo") {
      setEquipmentId("");
      setActiveTicket(null);
      goStep("sede", -1);
      return;
    }
    if (step === "form") {
      if (lockedSelection) leaveWizard();
      else goStep("equipo", -1);
      return;
    }
    if (step === "resumen") goStep("form", -1);
  }

  async function refreshActiveTicket(nextEquipmentId: string): Promise<EquipmentActiveTicket | null> {
    const token = await readToken();
    if (!token || !nextEquipmentId) {
      setActiveTicket(null);
      return null;
    }
    setCheckingActive(true);
    try {
      const data = await loadEquipmentHistory(token, nextEquipmentId);
      const open = data.activeTicket ?? null;
      setActiveTicket(open);
      return open;
    } catch {
      setActiveTicket(null);
      return null;
    } finally {
      setCheckingActive(false);
    }
  }

  const hourOptions = useMemo(() => {
    const hours = availableHoursForDate(preferredDate);
    return hours.map((hour) => ({ id: hour, label: hour }));
  }, [preferredDate]);

  useEffect(() => {
    if (!preferredTime) {
      if (hourOptions[0]) setPreferredTime(hourOptions[0].id);
      return;
    }
    if (!hourOptions.some((item) => item.id === preferredTime)) {
      setPreferredTime(hourOptions[0]?.id ?? "");
    }
  }, [hourOptions, preferredTime]);

  const reload = useCallback(async () => {
      const token = await readToken();
    if (!token) {
      setListLoading(false);
      return;
    }
    setListLoading(true);
    try {
      const [locs, eqs, catalog] = await Promise.all([
        loadList(token, "/v1/locations"),
        loadList(token, "/v1/equipment"),
        loadModels(token),
      ]);
      setLocations(locs.items);
      setEquipment(eqs.items);
      setModels(Object.fromEntries(catalog.models.map((model) => [String(model.id), String(model.name)])));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar");
    } finally {
      setListLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  useEffect(() => {
    if (bootstrapped || listLoading) return;
    const prefEq = typeof params.equipmentId === "string" ? params.equipmentId : "";
    const prefLoc = typeof params.locationId === "string" ? params.locationId : "";
    if (prefEq) {
      const unit = equipment.find((row) => String(row.id) === prefEq);
      if (unit) {
        setEquipmentId(String(unit.id));
        setLocationId(String(unit.location_id || prefLoc || ""));
        setLockedSelection(true);
        setStep("form");
        setBootstrapped(true);
        void refreshActiveTicket(String(unit.id));
        return;
      }
    }
    if (prefLoc && locations.some((row) => String(row.id) === prefLoc)) {
      setLocationId(prefLoc);
      setStep("equipo");
    }
    setBootstrapped(true);
  }, [bootstrapped, listLoading, locations, equipment, params.equipmentId, params.locationId]);

  useEffect(() => {
    if (!equipmentId || lockedSelection) return;
    void refreshActiveTicket(equipmentId);
  }, [equipmentId, lockedSelection]);

  useEffect(() => {
    const success = step === "exito" && Boolean(created);
    setTabBarHidden(success);
    return () => setTabBarHidden(false);
  }, [step, created, navigation, defaultTabBar]);

  useEffect(() => {
    if (step !== "exito" || !created) return;
    scale.setValue(0.4);
    opacity.setValue(0);
    check.setValue(0);
    content.setValue(0);
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]),
      Animated.timing(check, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(content, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    const timer = setTimeout(() => {
      router.replace(`/client/ticket/${encodeURIComponent(created.id)}`);
    }, SUCCESS_HOLD_MS);
    return () => clearTimeout(timer);
  }, [step, created, scale, opacity, check, content]);

  const selectedLocation = useMemo(
    () => locations.find((row) => String(row.id) === locationId) ?? null,
    [locations, locationId],
  );

  useEffect(() => {
    if (!selectedLocation) return;
    setContactName(String(selectedLocation.access_contact ?? "").trim());
    setContactTitle(String(selectedLocation.access_contact_title ?? "").trim());
    setContactPhone(String(selectedLocation.phone ?? "").trim());
    setContactNotes(String(selectedLocation.notes ?? "").trim());
  }, [selectedLocation]);

  const equipmentAtSede = useMemo(
    () => equipment.filter((row) => String(row.location_id ?? "") === locationId),
    [equipment, locationId],
  );

  const selectedEquipment = useMemo(
    () => equipment.find((row) => String(row.id) === equipmentId) ?? null,
    [equipment, equipmentId],
  );

  const equipmentName = selectedEquipment
    ? models[String(selectedEquipment.model_id)] || "Equipo"
    : "Equipo";

  function resetWizard() {
    setStep("sede");
    setLocationId("");
    setEquipmentId("");
    setLockedSelection(false);
    setKind("corrective");
    setNotes("");
    setUrgent(false);
    setImmediateShip(false);
    setPreferredDate(todayLocal());
    setPreferredTime("");
    photos.forEach((photo) => releasePhotoPreview(photo.preview));
    setPhotos([]);
    setCreated(null);
    setError("");
    setBootstrapped(false);
  }

  async function addPhotos() {
    const remaining = 6 - photos.length;
    if (remaining <= 0) return;
    setError("");
    try {
      const selected = await pickPhotos(remaining);
      const batch = Date.now();
      const additions = selected.map((photo, index) => ({
        ...photo,
        id: `${batch}-${index}`,
        preview: photoPreviewUri(photo),
      }));
      setPhotos((current) => [...current, ...additions].slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron seleccionar las fotos");
    }
  }

  function removePhoto(id: string) {
    setPhotos((current) => {
      const next = current.filter((photo) => photo.id !== id);
      const removed = current.find((photo) => photo.id === id);
      releasePhotoPreview(removed?.preview);
      return next;
    });
  }

  function goToResumen() {
    if (activeTicket) {
      setError(`Ya hay una solicitud activa (${activeTicket.number}). Finalízala antes de pedir otra.`);
      return;
    }
    if (kind === "corrective" && !notes.trim()) {
      setError("Describe qué error está presentando tu equipo");
      return;
    }
    if (kind === "supplies" && !notes.trim()) {
      setError("Indica qué insumos necesitas");
      return;
    }
    if (kind === "corrective" || kind === "preventive") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
        setError("Elige una fecha preferida");
        return;
      }
      if (!hourOptions.some((item) => item.id === preferredTime)) {
        setError(
          hourOptions.length === 0
            ? "No quedan horarios disponibles hoy; elige otra fecha"
            : "Elige una hora preferida",
        );
        return;
      }
    }
    if (!contactName.trim() || !contactPhone.trim()) {
      setError("Persona de contacto y teléfono son obligatorios");
      return;
    }
    goStep("resumen");
  }

  async function submit() {
    const token = await readToken();
    if (!token || !selectedLocation || !selectedEquipment) return;
    if (activeTicket) {
      setError(`Ya hay una solicitud activa (${activeTicket.number}). Finalízala antes de pedir otra.`);
      return;
    }
    setBusy(true);
    setError("");
    const baseNote =
      notes.trim() ||
      (kind === "preventive" ? "Mantenimiento preventivo programado (equipo operando con normalidad)." : "");
    const extras =
      kind === "supplies"
        ? `Envío inmediato: ${immediateShip ? "Sí" : "No"}.`
        : `Preferencia de visita (solo guía): ${formatGuideDate(preferredDate)} ${preferredTime}. La fecha y hora finales las confirma TecnoQuito.`;
    const fullNotes = `${baseNote}\n\n${extras}`;
    try {
      const createdTicket = await createTicket(token, {
        companyId: String(selectedLocation.company_id),
        locationId: String(selectedLocation.id),
        equipmentId: String(selectedEquipment.id),
        type: kind,
        notes: fullNotes,
        urgency:
          kind === "preventive"
            ? "normal"
            : kind === "corrective"
              ? urgent
                ? "urgent"
                : "normal"
              : immediateShip
                ? "urgent"
                : "normal",
        contactOverride: {
          accessContact: contactName.trim(),
          accessContactTitle: contactTitle.trim(),
          phone: contactPhone.trim(),
          notes: contactNotes.trim(),
        },
      });
      if (photos.length > 0) {
        const results = await Promise.allSettled(
          photos.map((photo) =>
            uploadTicketRequestPhoto(
              token,
              createdTicket.id,
              photo.file,
              photo.contentType,
            ),
          ),
        );
        const keys = results
          .filter((row): row is PromiseFulfilledResult<string> => row.status === "fulfilled")
          .map((row) => row.value);
        if (keys.length > 0) {
          await setTicketRequestPhotos(token, createdTicket.id, keys).catch(() => {});
        }
      }
      setCreated(createdTicket);
      setStep("exito");
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la solicitud");
      setBusy(false);
    }
  }

  const stepTitle =
    step === "sede"
      ? "Elige la sede"
      : step === "equipo"
        ? "Elige el equipo"
        : step === "form"
          ? "Tipo de solicitud"
          : step === "resumen"
            ? "Resumen"
            : "Solicitud enviada";

  const progressSteps: Step[] = lockedSelection
    ? ["form", "resumen"]
    : ["sede", "equipo", "form", "resumen"];
  const progressIdx = progressSteps.indexOf(step === "exito" ? "resumen" : step);
  const stepNumber = progressIdx >= 0 ? progressIdx + 1 : 1;
  const stepTotal = progressSteps.length;
  const equipmentImageKey = firstImageKey(selectedEquipment);
  const locationLat =
    selectedLocation?.latitude == null ? null : Number(selectedLocation.latitude);
  const locationLng =
    selectedLocation?.longitude == null ? null : Number(selectedLocation.longitude);
  const hasLocationPin =
    locationLat != null &&
    locationLng != null &&
    Number.isFinite(locationLat) &&
    Number.isFinite(locationLng);

  if (step === "exito" && created) {
    return (
      <View style={styles.successScreen}>
        <View style={styles.successCenter}>
          <Animated.View style={[styles.successBadge, { opacity, transform: [{ scale }] }]}>
            <Animated.View style={{ opacity: check, transform: [{ scale: checkScale }] }}>
              <Icon name="check" size={56} color="#fff" />
            </Animated.View>
          </Animated.View>
          <Animated.View
            style={[
              styles.successCopy,
              {
                opacity: content,
                transform: [
                  {
                    translateY: content.interpolate({
                      inputRange: [0, 1],
                      outputRange: [12, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text style={styles.successHeroTitle}>Solicitud enviada</Text>
            <Text style={styles.successSub}>Número {created.number}</Text>
            <Text style={styles.successSub}>Te avisaremos cuando un técnico esté en camino.</Text>
            <PrimaryButton
              title="Continuar"
              onPress={() => router.replace(`/client/ticket/${encodeURIComponent(created.id)}`)}
            />
          </Animated.View>
        </View>
      </View>
    );
  }

  return (
    <Screen scrollKey={step}>
      {step !== "exito" ? (
        <Pressable onPress={handleBack} style={styles.back} hitSlop={8}>
          <Icon name="arrow-back" size={22} color={stitch.onSurface} />
          <Text style={styles.backText}>Volver</Text>
        </Pressable>
      ) : null}

      <Animated.View
        style={[
          styles.stepPane,
          { opacity: stepOpacity, transform: [{ translateX: stepSlide }] },
        ]}
      >
      {step !== "exito" && !activeTicket ? (
        <Text style={styles.stepMeta}>
          Paso {stepNumber}/{stepTotal}
        </Text>
      ) : null}
      <Text style={styles.title}>{stepTitle}</Text>
      {step !== "exito" && !activeTicket ? (
        <View style={styles.dots}>
          {progressSteps.map((item, i) => (
            <View key={item} style={[styles.dot, i <= progressIdx && styles.dotOn]} />
          ))}
        </View>
      ) : null}

      {checkingActive ? <Text style={styles.optionSub}>Verificando solicitudes…</Text> : null}

      {activeTicket && step !== "exito" ? (
        <Card style={styles.summary}>
          <Text style={styles.summaryLine}>Ya tienes una solicitud activa</Text>
          <Text style={styles.optionSub}>
            {activeTicket.number}. Debes esperar a que finalice para pedir un servicio nuevo de
            esta impresora.
          </Text>
          <PrimaryButton
            title="Ver solicitud activa"
            onPress={() => router.replace(`/client/ticket/${encodeURIComponent(activeTicket.id)}`)}
          />
        </Card>
      ) : null}

      {!activeTicket && step === "sede" ? (
        <>
          {listLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={stitch.primary} size="large" />
              <Text style={styles.loadingText}>Cargando sedes…</Text>
            </View>
          ) : null}
          {!listLoading && locations.length === 0 ? (
            <EmptyBanner message="Tu empresa aún no tiene sedes. Contacta a TecnoQuito." icon="location-on" />
          ) : null}
          {!listLoading
            ? locations.map((row) => (
                <Pressable
                  key={String(row.id)}
                  onPress={() => {
                    setLocationId(String(row.id));
                    setEquipmentId("");
                    setActiveTicket(null);
                    goStep("equipo");
                  }}
                  style={({ pressed }) => pressed && { opacity: 0.92 }}
                >
                  <Card style={styles.optionCard}>
                    <View style={styles.optionRow}>
                      <View style={styles.sedeIcon}>
                        <Icon name="apartment" size={22} color={stitch.primary} />
                      </View>
                      <View style={styles.optionBody}>
                        <Text style={styles.optionTitle}>{String(row.label)}</Text>
                        <Text style={styles.optionSub}>{String(row.address || "")}</Text>
                      </View>
                      <Icon name="chevron-right" size={22} color={stitch.secondary} />
                    </View>
                  </Card>
                </Pressable>
              ))
            : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </>
      ) : null}

      {!activeTicket && step === "equipo" ? (
        <>
          {listLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={stitch.primary} size="large" />
              <Text style={styles.loadingText}>Cargando equipos…</Text>
            </View>
          ) : null}
          {!listLoading && equipmentAtSede.length === 0 ? (
            <EmptyBanner message="No hay equipos en esta sede." icon="print" />
          ) : null}
          {!listLoading
            ? equipmentAtSede.map((row) => {
                const name = models[String(row.model_id)] ?? "Equipo";
                const imageKey = firstImageKey(row);
                return (
                  <Pressable
                    key={String(row.id)}
                    onPress={() => {
                      void (async () => {
                        const id = String(row.id);
                        setEquipmentId(id);
                        const open = await refreshActiveTicket(id);
                        if (!open) goStep("form");
                      })();
                    }}
                    style={({ pressed }) => pressed && { opacity: 0.92 }}
                  >
                    <Card style={styles.optionCard}>
                      <View style={styles.optionRow}>
                        <View style={[styles.equipThumb, imageKey ? styles.equipThumbWhite : null]}>
                          {imageKey ? (
                            <Image
                              source={{ uri: mediaObjectUrl(imageKey) }}
                              style={styles.equipThumbImage}
                              resizeMode="contain"
                            />
                          ) : (
                            <Icon name="print" size={28} color="#fff" />
                          )}
                        </View>
                        <View style={styles.optionBody}>
                          <Text style={styles.optionTitle}>{name}</Text>
                          <Text style={styles.optionSub}>N/S {String(row.serial)}</Text>
                        </View>
                        <Icon name="chevron-right" size={22} color={stitch.secondary} />
                      </View>
                    </Card>
                  </Pressable>
                );
              })
            : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </>
      ) : null}

      {!activeTicket && step === "form" ? (
        <>
          {lockedSelection && selectedLocation && selectedEquipment ? (
            <Card style={styles.summary}>
              <Text style={styles.summaryLine}>
                {String(selectedLocation.label)} · {equipmentName}
              </Text>
              <Text style={styles.optionSub}>N/S {String(selectedEquipment.serial)}</Text>
            </Card>
          ) : null}

          <Text style={styles.label}>¿Qué necesitas?</Text>
          <Pressable
            onPress={() => {
              setKind("preventive");
              setUrgent(false);
            }}
            style={({ pressed }) => pressed && { opacity: 0.92 }}
          >
            <Card style={[styles.optionCard, kind === "preventive" && styles.optionOn]}>
              <View style={styles.optionRow}>
                <View style={[styles.kindIcon, kind === "preventive" && styles.kindIconOn]}>
                  <Icon name="verified" size={26} color={kind === "preventive" ? stitch.primary : stitch.secondary} />
                </View>
                <View style={styles.optionBody}>
                  <Text style={styles.optionTitle}>Mantenimiento preventivo</Text>
                  <Text style={styles.optionSub}>Mi máquina está funcionando bien, solo necesito mantenimiento preventivo.</Text>
                </View>
                {kind === "preventive" ? <Icon name="check-circle" size={22} color={stitch.primary} /> : null}
              </View>
            </Card>
          </Pressable>
          <Pressable onPress={() => setKind("corrective")} style={({ pressed }) => pressed && { opacity: 0.92 }}>
            <Card style={[styles.optionCard, kind === "corrective" && styles.optionOn]}>
              <View style={styles.optionRow}>
                <View style={[styles.kindIcon, kind === "corrective" && styles.kindIconOn]}>
                  <Icon name="build" size={26} color={kind === "corrective" ? stitch.primary : stitch.secondary} />
                </View>
                <View style={styles.optionBody}>
                  <Text style={styles.optionTitle}>Mantenimiento correctivo</Text>
                  <Text style={styles.optionSub}>Mi máquina está presentando un error o falla.</Text>
                </View>
                {kind === "corrective" ? <Icon name="check-circle" size={22} color={stitch.primary} /> : null}
              </View>
            </Card>
          </Pressable>
          <Pressable
            onPress={() => {
              setKind("supplies");
              setUrgent(false);
            }}
            style={({ pressed }) => pressed && { opacity: 0.92 }}
          >
            <Card style={[styles.optionCard, kind === "supplies" && styles.optionOn]}>
              <View style={styles.optionRow}>
                <View style={[styles.kindIcon, kind === "supplies" && styles.kindIconOn]}>
                  <Icon name="inventory-2" size={26} color={kind === "supplies" ? stitch.primary : stitch.secondary} />
                </View>
                <View style={styles.optionBody}>
                  <Text style={styles.optionTitle}>Insumos</Text>
                  <Text style={styles.optionSub}>Necesito tóner u otros suministros.</Text>
                </View>
                {kind === "supplies" ? <Icon name="check-circle" size={22} color={stitch.primary} /> : null}
              </View>
            </Card>
          </Pressable>

          {(kind === "corrective" || kind === "preventive") && typeof selectedLocation?.service_price_cents === "number" ? (
            <Text style={styles.optionSub}>
              Precio de referencia de la visita: {new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" })
                .format(selectedLocation.service_price_cents / 100)}
            </Text>
          ) : null}
          <Text style={styles.label}>
            {kind === "corrective"
              ? "¿Qué error está presentando tu equipo?"
              : kind === "preventive"
                ? "Comentarios adicionales (opcional)"
                : "¿Qué insumos necesitas?"}
          </Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={notes}
            onChangeText={(value) => {
              setNotes(value);
              if (error) setError("");
            }}
            placeholder={
              kind === "supplies"
                ? "Ej. Tóner negro y cyan, queda para 1 día"
                : kind === "preventive"
                  ? "Ej. Limpieza general y revisión de rodillos"
                  : "Ej. Me está saliendo rayas amarillas o no imprime"
            }
            placeholderTextColor={stitch.secondary}
            multiline
          />

          {kind === "corrective" || kind === "preventive" ? (
            <>
              {kind === "corrective" ? (
                <Pressable
                  onPress={() => setUrgent((value) => !value)}
                  style={[styles.urgentRow, urgent && styles.urgentOn]}
                >
                  <Icon name={urgent ? "check-box" : "check-box-outline-blank"} size={22} color={stitch.primary} />
                  <Text style={styles.urgentText}>Marcar como urgente</Text>
                </Pressable>
              ) : null}

              <Text style={styles.label}>Fecha preferida</Text>
              <NativeDateInput
                value={preferredDate}
                onChange={setPreferredDate}
                min={todayLocal()}
              />

              <SelectMenu
                label="Hora preferida"
                value={preferredTime}
                options={hourOptions}
                onChange={setPreferredTime}
                placeholder={hourOptions.length ? "Elegir hora" : "Sin horarios hoy"}
              />
            </>
          ) : (
            <>
              <Pressable
                onPress={() => setImmediateShip((value) => !value)}
                style={[styles.urgentRow, immediateShip && styles.urgentOn]}
              >
                <Icon
                  name={immediateShip ? "check-box" : "check-box-outline-blank"}
                  size={22}
                  color={stitch.primary}
                />
                <Text style={styles.urgentText}>Envío inmediato</Text>
              </Pressable>
              {immediateShip ? (
                <Text style={styles.guideNote}>
                  El envío inmediato puede aplicar tasas adicionales de logística y transporte.
                </Text>
              ) : null}
            </>
          )}

          <Text style={styles.label}>Persona de contacto *</Text>
          <TextInput
            style={styles.input}
            value={contactName}
            onChangeText={setContactName}
            placeholder="Nombre de quien atiende"
            placeholderTextColor={stitch.secondary}
          />
          <Text style={styles.label}>Cargo</Text>
          <TextInput
            style={styles.input}
            value={contactTitle}
            onChangeText={setContactTitle}
            placeholder="Ej. Recepcionista, Contadora"
            placeholderTextColor={stitch.secondary}
          />
          <Text style={styles.label}>Teléfono *</Text>
          <TextInput
            style={styles.input}
            value={contactPhone}
            onChangeText={setContactPhone}
            keyboardType="phone-pad"
            placeholder="Ej. 0991234567"
            placeholderTextColor={stitch.secondary}
          />
          <Text style={styles.label}>Observaciones</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={contactNotes}
            onChangeText={setContactNotes}
            placeholder="Guardia, portería, piso o referencias"
            placeholderTextColor={stitch.secondary}
            multiline
          />

          <Text style={styles.label}>Fotos (opcional, máx. 6)</Text>
          <View style={styles.photoRow}>
            {photos.map((photo) => (
              <Pressable key={photo.id} onPress={() => removePhoto(photo.id)} style={styles.photoThumbWrap}>
                <Image source={{ uri: photo.preview }} style={styles.photoThumb} />
                <View style={styles.photoRemove}>
                  <Icon name="close" size={14} color="#fff" />
                </View>
              </Pressable>
            ))}
            {photos.length < 6 ? (
              <Pressable onPress={() => void addPhotos()} style={styles.photoAdd}>
                <Icon name="add-a-photo" size={22} color={stitch.secondary} />
              </Pressable>
            ) : null}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <OutlineButton
              title="Cancelar"
              onPress={() => {
                void (async () => {
                  if (!(await confirmCancelPedido())) return;
                  resetWizard();
                  leaveWizard();
                })();
              }}
            />
            <PrimaryButton title="Continuar" onPress={goToResumen} />
          </View>
        </>
      ) : null}

      {!activeTicket && step === "resumen" ? (
        <>
          <Card style={styles.summary}>
            <View style={[styles.equipPreview, equipmentImageKey ? styles.equipPreviewWhite : null]}>
              {equipmentImageKey ? (
                <Image
                  source={{ uri: mediaObjectUrl(equipmentImageKey) }}
                  style={styles.equipPreviewImage}
                  resizeMode="contain"
                />
              ) : (
                <Icon name="print" size={48} color={stitch.secondary} />
              )}
            </View>

            <Text style={styles.summaryLabel}>Sede</Text>
            <Text style={styles.summaryLine}>{String(selectedLocation?.label || "—")}</Text>
            <Text style={styles.optionSub}>{String(selectedLocation?.address || "")}</Text>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Persona de contacto</Text>
            <Text style={styles.summaryLine}>{textOrDash(contactName)}</Text>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Cargo</Text>
            <Text style={styles.summaryLine}>
              {textOrDash(contactTitle)}
            </Text>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Teléfono</Text>
            <Text style={styles.summaryLine}>{displayPhone(contactPhone)}</Text>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Observaciones</Text>
            <Text style={styles.summaryDetail}>{textOrDash(contactNotes)}</Text>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Ubicación</Text>
            {hasLocationPin ? (
              <View style={styles.mapWrap}>
                <LocationMapPicker
                  initialLatitude={locationLat}
                  initialLongitude={locationLng}
                  locked
                  onCenterChange={() => {}}
                />
              </View>
            ) : (
              <Text style={styles.optionSub}>Sin pin de mapa en esta sede</Text>
            )}

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Equipo</Text>
            <Text style={styles.summaryLine}>{equipmentName}</Text>
            <Text style={styles.optionSub}>
              N/S {selectedEquipment ? String(selectedEquipment.serial) : "—"}
            </Text>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Tipo</Text>
            <View style={styles.badgeRow}>
              <Badge text={kindLabel(kind)} tone="type" />
              {kind === "corrective" && urgent ? <Badge text="Urgente" tone="warn" /> : null}
              {kind === "supplies" && immediateShip ? (
                <Badge text="Envío inmediato" tone="warn" />
              ) : null}
            </View>

            <Text style={[styles.summaryLabel, styles.summaryGap]}>Detalle</Text>
            <Text style={styles.summaryDetail}>{notes.trim() || "—"}</Text>

            {kind === "corrective" || kind === "preventive" ? (
              <>
                <Text style={[styles.summaryLabel, styles.summaryGap]}>Preferencia de visita</Text>
                <Text style={styles.summaryLine}>
                  {formatGuideDate(preferredDate)} · {preferredTime}
                </Text>
                <Text style={styles.guideNote}>
                  Solo guía: la fecha y hora finales las confirma el administrador.
                </Text>
              </>
            ) : immediateShip ? (
              <>
                <Text style={[styles.summaryLabel, styles.summaryGap]}>Envío</Text>
                <Text style={styles.summaryLine}>Inmediato</Text>
              </>
            ) : null}

            {photos.length > 0 ? (
              <>
                <Text style={[styles.summaryLabel, styles.summaryGap]}>Fotos</Text>
                <Text style={styles.optionSub}>
                  {photos.length} {photos.length === 1 ? "archivo" : "archivos"} adjuntos
                </Text>
              </>
            ) : null}
          </Card>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ConfirmActionButton
            title="Enviar solicitud"
            busyTitle="Enviando…"
            busy={busy}
            disabled={busy}
            confirm={{
              title: "¿Enviar solicitud?",
              message: "Tecnoquito recibirá tu pedido con la sede, equipo y horario elegidos.",
            }}
            onConfirm={() => void submit()}
          />
        </>
      ) : null}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backText: { ...type.labelMd, color: stitch.onSurface, fontWeight: "600" },
  stepPane: { gap: 12 },
  stepMeta: { ...type.labelSm, color: stitch.primary, textTransform: "uppercase", marginTop: 4 },
  title: { ...type.headlineLg, color: stitch.onSurface },
  loading: { alignItems: "center", justifyContent: "center", gap: 12, paddingVertical: 40 },
  loadingText: { ...type.labelMd, color: stitch.secondary },
  dots: { flexDirection: "row", gap: 8, marginBottom: 4 },
  dot: {
    flex: 1,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  dotOn: { backgroundColor: stitch.primary },
  error: { ...type.labelMd, color: stitch.error },
  optionCard: { gap: 4 },
  optionOn: { borderColor: stitch.primary, backgroundColor: "#fff5f5" },
  optionRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  optionBody: { flex: 1, minWidth: 0, gap: 2 },
  optionTitle: { ...type.headlineMd, fontSize: 17, color: stitch.onSurface, flex: 1 },
  optionSub: { ...type.bodyMd, color: stitch.secondary, fontSize: 14 },
  sedeIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#fff1f1",
    alignItems: "center",
    justifyContent: "center",
  },
  equipThumb: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: stitch.primaryContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  equipThumbWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  equipThumbImage: { width: "100%", height: "100%" },
  kindIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: stitch.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  kindIconOn: { backgroundColor: "#ffe8e8" },
  actions: { gap: space.sm, marginTop: 4 },
  summary: { gap: 4, backgroundColor: stitch.surfaceContainerLow },
  summaryLine: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  summaryLabel: {
    ...type.labelSm,
    color: stitch.secondary,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  summaryGap: { marginTop: 10 },
  summaryDetail: { ...type.bodyMd, color: stitch.onSurface, lineHeight: 22 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  label: { ...type.labelSm, color: stitch.secondary, marginTop: 4 },
  guideNote: { ...type.labelMd, color: stitch.secondary, fontSize: 12, lineHeight: 16 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...type.bodyMd,
    color: stitch.onSurface,
  },
  multiline: { minHeight: 110, textAlignVertical: "top" },
  urgentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
  },
  urgentOn: { borderColor: stitch.primary, backgroundColor: "#fff5f5" },
  urgentText: { ...type.bodyMd, color: stitch.onSurface, fontWeight: "600" },
  equipPreview: {
    width: "100%",
    aspectRatio: 1.35,
    borderRadius: radius.sm,
    backgroundColor: stitch.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 8,
  },
  equipPreviewWhite: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  equipPreviewImage: { width: "100%", height: "100%" },
  mapWrap: {
    marginTop: 4,
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photoThumbWrap: { width: 72, height: 72, borderRadius: radius.md, overflow: "hidden" },
  photoThumb: { width: 72, height: 72 },
  photoRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoAdd: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    backgroundColor: stitch.surfaceContainerLowest,
    alignItems: "center",
    justifyContent: "center",
    ...cardShadow,
  },
  successScreen: {
    flex: 1,
    backgroundColor: stitch.background,
    paddingHorizontal: 28,
    justifyContent: "center",
    alignItems: "center",
    ...(Platform.OS === "web"
      ? ({
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: "100%",
          height: "100%",
          minHeight: "100vh",
          minWidth: "100vw",
          zIndex: 99999,
        } as object)
      : { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 99999 }),
  },
  successCenter: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 28,
  },
  successBadge: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: SUCCESS,
    alignItems: "center",
    justifyContent: "center",
  },
  successCopy: { alignItems: "center", gap: 8, paddingHorizontal: 12 },
  successHeroTitle: {
    ...type.headlineLg,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: "700",
    color: stitch.onSurface,
    textAlign: "center",
  },
  successSub: {
    ...type.bodyMd,
    color: stitch.secondary,
    textAlign: "center",
  },
});
