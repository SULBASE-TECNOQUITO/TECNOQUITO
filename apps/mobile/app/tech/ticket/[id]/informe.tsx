import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  TEXT_MAX,
  loadCatalogProducts,
  loadMe,
  loadTicketReport,
  mediaObjectUrl,
  saveTicketReport,
  type CatalogProduct,
  type ReportTemplate,
  type Ticket,
  type VisitReport,
} from "../../../../src/api";
import { Icon, PrimaryButton, Screen } from "../../../../src/chrome";
import { readToken } from "../../../../src/session";
import { radius, space, stitch, type } from "../../../../src/theme";

const MAINTENANCE_ITEMS = [
  "Inspección visual",
  "Limpieza de ADF",
  "Tóner residual",
  "Vidrio de exposición",
  "Unidades de imagen (K, C, M, Y)",
  "Lubricación manga del fusor",
  "Rodillos de bandejas",
  "Unidad de transferencia",
  "Sensor ID",
] as const;

const TONER_KEYS = ["BK", "C", "M", "Y"] as const;
const TONER_LEVELS = ["Vacío", "20%", "40%", "60%", "80%", "100%"] as const;
const TONER_TYPES = ["Originales", "Compatible"] as const;

function firstImageKey(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0]) return parsed[0];
  } catch {
    if (!raw.startsWith("[")) return raw.trim();
  }
  return null;
}

function productLabel(p: CatalogProduct) {
  return p.sku ? `${p.name} (${p.sku})` : p.name;
}

function parseObject<T extends Record<string, unknown>>(raw?: string | null): T {
  if (!raw) return {} as T;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as T;
  } catch {
    /* ignore */
  }
  return {} as T;
}

function todayIsoDate() {
  return new Date().toLocaleDateString("es-EC", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function limit(value: string) {
  return value.slice(0, TEXT_MAX);
}

export default function InformeServicio() {
  const { id, stop, of } = useLocalSearchParams<{ id: string; stop?: string; of?: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [template, setTemplate] = useState<ReportTemplate | null>(null);
  const [supplyProducts, setSupplyProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsSignature, setNeedsSignature] = useState(false);

  const [symptom, setSymptom] = useState("");
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [tonerLevels, setTonerLevels] = useState<Record<string, string>>({
    BK: "",
    C: "",
    M: "",
    Y: "",
  });
  const [tonerType, setTonerType] = useState("");
  const [selectedParts, setSelectedParts] = useState<Record<string, boolean>>({});
  const [wornParts, setWornParts] = useState("");
  const [observations, setObservations] = useState("");
  const [result, setResult] = useState("");
  const [technicalNotes, setTechnicalNotes] = useState("");
  const [counterBn, setCounterBn] = useState("");
  const [counterColor, setCounterColor] = useState("");

  const stopNumber = Number(stop) || 1;

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token || !id) return;
      try {
        const [data, catalog, me] = await Promise.all([
          loadTicketReport(token, id),
          loadCatalogProducts(token),
          loadMe(token),
        ]);
        if (!me.signatureKey) {
          setNeedsSignature(true);
          setError("Guarda tu firma en Perfil antes de llenar el informe");
        } else {
          setNeedsSignature(false);
        }
        setTicket(data.ticket);
        setTemplate(data.template);
        setSupplyProducts(catalog.products.filter((p) => p.category_id !== "impresoras"));
        const report = data.report as VisitReport | null;

        const savedChecklist = parseObject<Record<string, boolean>>(report?.checklist_json);
        const nextChecklist: Record<string, boolean> = {};
        for (const item of MAINTENANCE_ITEMS) {
          nextChecklist[item] = Boolean(savedChecklist[item]);
        }
        for (const [key, value] of Object.entries(savedChecklist)) {
          if (!(key in nextChecklist)) nextChecklist[key] = Boolean(value);
        }
        setChecklist(nextChecklist);

        const savedToner = parseObject<Record<string, string>>(report?.toner_levels_json);
        setTonerLevels({
          BK: savedToner.BK || "",
          C: savedToner.C || "",
          M: savedToner.M || "",
          Y: savedToner.Y || "",
        });
        setTonerType(report?.toner_type || "");
        setWornParts(report?.worn_parts || "");
        setObservations(report?.observations || "");
        setResult(report?.result || "");
        setSymptom(report?.symptom || data.ticket.notes || "");
        setTechnicalNotes(report?.technical_notes || "");
        setCounterBn(report?.counter_bn != null ? String(report.counter_bn) : "");
        setCounterColor(report?.counter_color != null ? String(report.counter_color) : "");

        const partsMap: Record<string, boolean> = {};
        const savedParts = (report?.parts || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const products = catalog.products.filter((p) => p.category_id !== "impresoras");
        for (const p of products) {
          const label = productLabel(p);
          if (savedParts.includes(label) || savedParts.includes(p.name) || savedParts.includes(p.sku)) {
            partsMap[p.id] = true;
          }
        }
        setSelectedParts(partsMap);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cargar el informe");
      }
    })();
  }, [id]);

  const equipment = ticket?.equipment_name || "Equipo";
  const serial = ticket?.equipment_serial || "—";
  const place = ticket?.company_name || "Cliente";
  const sede = ticket?.location_label || "—";
  const equipmentImage = firstImageKey(ticket?.equipment_image_keys_json);

  const chosenParts = useMemo(
    () => supplyProducts.filter((p) => selectedParts[p.id]).map(productLabel),
    [supplyProducts, selectedParts],
  );
  const chosenChecklist = useMemo(
    () => Object.entries(checklist).filter(([, on]) => on).map(([label]) => label),
    [checklist],
  );

  function toggleCheck(item: string) {
    setChecklist((prev) => ({ ...prev, [item]: !prev[item] }));
  }

  function togglePart(productId: string) {
    setSelectedParts((prev) => ({ ...prev, [productId]: !prev[productId] }));
  }

  function setToner(key: string, level: string) {
    setTonerLevels((prev) => ({
      ...prev,
      [key]: prev[key] === level ? "" : level,
    }));
  }

  async function continueToClose() {
    const token = await readToken();
    if (!token || !id) return;
    if (needsSignature) {
      setError("Guarda tu firma en Perfil antes de continuar");
      return;
    }
    if (!chosenChecklist.length && !technicalNotes.trim() && !symptom.trim()) {
      setError("Marca el checklist, indica la falla o agrega notas del trabajo");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveTicketReport(token, id, {
        symptom: limit(symptom),
        tasks: chosenChecklist,
        technicalNotes: limit(technicalNotes),
        parts: limit(chosenParts.join(", ")),
        counterBn: counterBn.trim() ? Number(counterBn.replace(/\D/g, "").slice(0, 12)) : null,
        counterColor: counterColor.trim()
          ? Number(counterColor.replace(/\D/g, "").slice(0, 12))
          : null,
        checklist,
        tonerLevels,
        tonerType,
        wornParts: limit(wornParts),
        observations: limit(observations),
        result: limit(result),
        submit: false,
      });
      router.push({
        pathname: "/tech/ticket/[id]/cierre",
        params: { id, stop: String(stopNumber), of: String(of || 1) },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el borrador");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>Informe Técnico de Servicio</Text>
        <Text style={styles.sub}>
          Parada {stopNumber}: {place}
        </Text>
      </View>

      {needsSignature ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>Debes guardar tu firma de técnico en Perfil para continuar.</Text>
          <PrimaryButton title="Ir a Perfil" icon="person" onPress={() => router.push("/tech/perfil")} />
        </View>
      ) : null}

      <Text style={styles.section}>1. Datos de la visita</Text>
      <View style={styles.equipBox}>
        {equipmentImage ? (
          <Image source={{ uri: mediaObjectUrl(equipmentImage) }} style={styles.equipImage} resizeMode="contain" />
        ) : (
          <View style={[styles.equipImage, styles.equipImagePlaceholder]}>
            <Icon name="print" size={36} color={stitch.secondary} />
          </View>
        )}
        <View style={styles.equipText}>
          <Text style={styles.equipName}>{equipment}</Text>
          <Text style={styles.meta}>N/S: {serial}</Text>
          <Text style={styles.meta}>
            {place} · {sede}
          </Text>
          <Text style={styles.meta}>
            Ticket {ticket?.number || "—"} · {todayIsoDate()}
          </Text>
          <Text style={styles.meta}>Llegada y salida se registran automáticamente</Text>
        </View>
      </View>
      {template ? <Text style={styles.hint}>Ficha oficial: {template.name}</Text> : null}

      <Text style={styles.section}>2. Contadores</Text>
      <View style={styles.row}>
        <View style={styles.half}>
          <Text style={styles.miniLabel}>B/N</Text>
          <TextInput
            value={counterBn}
            onChangeText={(v) => setCounterBn(v.replace(/\D/g, "").slice(0, 12))}
            keyboardType="number-pad"
            style={styles.input}
          />
        </View>
        <View style={styles.half}>
          <Text style={styles.miniLabel}>Color</Text>
          <TextInput
            value={counterColor}
            onChangeText={(v) => setCounterColor(v.replace(/\D/g, "").slice(0, 12))}
            keyboardType="number-pad"
            style={styles.input}
          />
        </View>
      </View>

      <Text style={styles.section}>3. Falla reportada</Text>
      <TextInput
        value={symptom}
        onChangeText={(v) => setSymptom(limit(v))}
        maxLength={TEXT_MAX}
        style={[styles.input, styles.multiline]}
        multiline
      />
      <Text style={styles.counter}>{symptom.length}/{TEXT_MAX}</Text>

      <Text style={styles.section}>4. Checklist de mantenimiento</Text>
      {MAINTENANCE_ITEMS.map((item) => {
        const on = Boolean(checklist[item]);
        return (
          <Pressable key={item} onPress={() => toggleCheck(item)} style={styles.checkRow}>
            <Icon
              name={on ? "check-box" : "check-box-outline-blank"}
              size={22}
              color={on ? stitch.primary : stitch.secondary}
            />
            <Text style={styles.checkText}>{item}</Text>
          </Pressable>
        );
      })}

      <Text style={styles.label}>Niveles de tóner</Text>
      {TONER_KEYS.map((key) => (
        <View key={key} style={styles.tonerRow}>
          <Text style={styles.tonerKey}>{key}</Text>
          <View style={styles.chipRow}>
            {TONER_LEVELS.map((level) => {
              const on = tonerLevels[key] === level;
              return (
                <Pressable
                  key={level}
                  onPress={() => setToner(key, level)}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{level}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      <Text style={styles.label}>Tipo de tóner</Text>
      <View style={styles.chipRow}>
        {TONER_TYPES.map((option) => {
          const on = tonerType === option;
          return (
            <Pressable
              key={option}
              onPress={() => setTonerType(on ? "" : option)}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{option}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.section}>5. Trabajo / repuestos usados</Text>
      {supplyProducts.length === 0 ? (
        <Text style={styles.hint}>No hay productos de insumos en el catálogo.</Text>
      ) : (
        supplyProducts.map((product) => {
          const on = Boolean(selectedParts[product.id]);
          return (
            <Pressable key={product.id} onPress={() => togglePart(product.id)} style={styles.checkRow}>
              <Icon
                name={on ? "check-box" : "check-box-outline-blank"}
                size={22}
                color={on ? stitch.primary : stitch.secondary}
              />
              <Text style={styles.checkText}>{productLabel(product)}</Text>
            </Pressable>
          );
        })
      )}
      <Text style={styles.miniLabel}>Detalle del trabajo (opcional)</Text>
      <TextInput
        value={technicalNotes}
        onChangeText={(v) => setTechnicalNotes(limit(v))}
        maxLength={TEXT_MAX}
        style={[styles.input, styles.multiline]}
        multiline
      />
      <Text style={styles.counter}>{technicalNotes.length}/{TEXT_MAX}</Text>

      <Text style={styles.section}>6. Repuestos próximos a cambio</Text>
      <TextInput
        value={wornParts}
        onChangeText={(v) => setWornParts(limit(v))}
        maxLength={TEXT_MAX}
        style={[styles.input, styles.multiline]}
        multiline
      />
      <Text style={styles.counter}>{wornParts.length}/{TEXT_MAX}</Text>

      <Text style={styles.section}>7. Observaciones</Text>
      <TextInput
        value={observations}
        onChangeText={(v) => setObservations(limit(v))}
        maxLength={TEXT_MAX}
        style={[styles.input, styles.multiline]}
        multiline
      />
      <Text style={styles.counter}>{observations.length}/{TEXT_MAX}</Text>

      <Text style={styles.section}>8. Resultado</Text>
      <TextInput
        value={result}
        onChangeText={(v) => setResult(limit(v))}
        maxLength={TEXT_MAX}
        style={[styles.input, styles.multiline]}
        multiline
      />
      <Text style={styles.counter}>{result.length}/{TEXT_MAX}</Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <PrimaryButton
        title={busy ? "Guardando…" : "Continuar a Cierre"}
        icon="arrow-forward"
        disabled={busy || needsSignature}
        onPress={() => void continueToClose()}
      />
      <Pressable onPress={() => router.back()}>
        <Text style={styles.back}>Volver</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4, marginBottom: 4 },
  title: { ...type.headlineMd, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary },
  section: {
    ...type.labelMd,
    color: stitch.onSurface,
    fontWeight: "800",
    marginTop: 14,
    marginBottom: 2,
  },
  warnBox: {
    gap: 10,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  warnText: { ...type.bodyMd, color: stitch.onSurface },
  equipBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    padding: 14,
  },
  equipImage: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerHigh,
  },
  equipImagePlaceholder: { alignItems: "center", justifyContent: "center" },
  equipText: { flex: 1, gap: 2, minWidth: 0 },
  equipName: { ...type.bodyMd, fontWeight: "700", color: stitch.onSurface },
  meta: { ...type.labelMd, color: stitch.secondary },
  label: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", marginTop: 10 },
  miniLabel: { ...type.labelSm, color: stitch.secondary, marginTop: 6 },
  counter: { ...type.labelSm, color: stitch.secondary, textAlign: "right" },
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
  multiline: { minHeight: 88, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 10, alignItems: "center", marginTop: 6 },
  half: { flex: 1, gap: 4 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  checkText: { ...type.bodyMd, color: stitch.onSurface, flex: 1 },
  tonerRow: { gap: 6, marginTop: 8 },
  tonerKey: { ...type.labelMd, fontWeight: "700", color: stitch.onSurface },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  chipOn: {
    borderColor: stitch.primary,
    backgroundColor: stitch.primaryContainer,
  },
  chipText: { ...type.labelMd, color: stitch.onSurface },
  chipTextOn: { color: stitch.onPrimaryContainer, fontWeight: "700" },
  hint: { ...type.labelSm, color: stitch.secondary, marginTop: 6 },
  error: { ...type.bodyMd, color: stitch.error, marginTop: 8 },
  back: { ...type.labelMd, color: stitch.secondary, textAlign: "center", marginTop: space.sm },
});
