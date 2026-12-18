import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { mediaObjectUrl } from "./api";
import { Icon } from "./chrome";
import {
  counterBelowLastMessage,
  counterRegression,
  counterRegressionMessage,
  MAX_RECEIPT_PHOTOS,
  type LastCounterReadings,
} from "./printer-counter-rules";
import { radius, stitch, type } from "./theme";

export type ReturnReceiptDraft = {
  counterBn: string;
  counterColor: string;
  observations: string;
  photoKeys: string[];
  /** Lectura menor que la anterior: el supervisor confirma que la previa estaba mal. */
  counterCorrection: boolean;
};

export function PrinterReturnReceiptFields({
  draft,
  onChange,
  onAddPhotos,
  busy,
  sectionTitle = "Recepción en bodega",
  variant = "full",
  lastCounters = null,
  onCounterBlock,
  photoHeaders,
}: {
  draft: ReturnReceiptDraft;
  onChange: (next: ReturnReceiptDraft) => void;
  onAddPhotos: () => Promise<void>;
  photoHeaders?: Record<string, string>;
  busy: boolean;
  sectionTitle?: string;
  /** `minimal` = devolución sin informe (solo notas y fotos). */
  variant?: "full" | "minimal";
  lastCounters?: LastCounterReadings | null;
  onCounterBlock?: (message: string | null) => void;
}) {
  const minimal = variant === "minimal";
  const regression = counterRegression(draft, lastCounters);
  const needsCorrection = regression.bn || regression.color;
  const bnFieldError = !draft.counterCorrection && regression.bn && lastCounters
    ? counterBelowLastMessage("bn", lastCounters)
    : null;
  const colorFieldError = !draft.counterCorrection && regression.color && lastCounters
    ? counterBelowLastMessage("color", lastCounters)
    : null;

  function commitDraft(next: ReturnReceiptDraft) {
    onChange(next);
    onCounterBlock?.(counterRegressionMessage(next, lastCounters));
  }

  function patchCounters(patch: Partial<ReturnReceiptDraft>) {
    const next = { ...draft, ...patch };
    if (!("counterCorrection" in patch)) {
      const reg = counterRegression(next, lastCounters);
      if (!reg.bn && !reg.color) next.counterCorrection = false;
    }
    commitDraft(next);
  }

  /** Siempre permite teclear; si el valor queda por debajo de la última lectura, muestra error y bloquea el deslizador. */
  function changeCounter(field: "bn" | "color", raw: string) {
    const cleaned = raw.replace(/\D/g, "").slice(0, 9);
    patchCounters(field === "bn" ? { counterBn: cleaned } : { counterColor: cleaned });
  }

  async function pickPhotos() {
    if (busy || draft.photoKeys.length >= MAX_RECEIPT_PHOTOS) return;
    await onAddPhotos();
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.section}>{sectionTitle}</Text>
      {!minimal && (lastCounters?.counter_bn != null || lastCounters?.counter_color != null) ? (
        <Text style={styles.hint}>
          Última lectura registrada:
          {lastCounters?.counter_bn != null ? ` B/N ${lastCounters.counter_bn.toLocaleString("es-CO")}` : ""}
          {lastCounters?.counter_color != null ? ` · Color ${lastCounters.counter_color.toLocaleString("es-CO")}` : ""}
        </Text>
      ) : null}
      {!minimal ? <View style={styles.row}>
        <View style={styles.field}>
          <Text style={styles.label}>Contador B/N</Text>
          <TextInput
            accessibilityLabel="Contador blanco y negro"
            value={draft.counterBn}
            onChangeText={(counterBn) => changeCounter("bn", counterBn)}
            keyboardType="number-pad"
            editable={!busy}
            style={[styles.input, bnFieldError && styles.inputError]}
            placeholder={lastCounters?.counter_bn != null
              ? lastCounters.counter_bn.toLocaleString("es-CO")
              : "Ej. 125430"}
          />
          {bnFieldError ? <Text style={styles.fieldError}>{bnFieldError}</Text> : null}
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Contador color</Text>
          <TextInput
            accessibilityLabel="Contador color"
            value={draft.counterColor}
            onChangeText={(counterColor) => changeCounter("color", counterColor)}
            keyboardType="number-pad"
            editable={!busy}
            style={[styles.input, colorFieldError && styles.inputError]}
            placeholder={lastCounters?.counter_color != null
              ? lastCounters.counter_color.toLocaleString("es-CO")
              : "Ej. 45210"}
          />
          {colorFieldError ? <Text style={styles.fieldError}>{colorFieldError}</Text> : null}
        </View>
      </View> : null}
      <View style={styles.fieldBlock}>
        <Text style={styles.label}>Observaciones</Text>
        <TextInput
          accessibilityLabel="Observaciones de recepción"
          value={draft.observations}
          onChangeText={(observations) => onChange({ ...draft, observations })}
          editable={!busy}
          multiline
          style={[styles.input, styles.textArea]}
          placeholder="Estado, accesorios, daños visibles…"
        />
      </View>
      {needsCorrection ? (
        <Pressable
          accessibilityState={{ checked: draft.counterCorrection }}
          onPress={() => {
            if (busy) return;
            const next = !draft.counterCorrection;
            if (!next && lastCounters) {
              patchCounters({
                counterCorrection: false,
                counterBn: lastCounters.counter_bn != null ? String(lastCounters.counter_bn) : draft.counterBn,
                counterColor: lastCounters.counter_color != null ? String(lastCounters.counter_color) : draft.counterColor,
              });
            } else {
              patchCounters({ counterCorrection: next });
            }
          }}
          style={({ pressed }) => [styles.checkRow, pressed && styles.checkRowPressed]}
        >
          <Icon
            name={draft.counterCorrection ? "check-box" : "check-box-outline-blank"}
            size={22}
            color={draft.counterCorrection ? stitch.primary : stitch.secondary}
          />
          <Text style={styles.checkLabel} pointerEvents="none">
            La lectura anterior del contador estaba mal; confirmo que la nueva es la correcta.
          </Text>
        </Pressable>
      ) : null}
      {needsCorrection && draft.counterCorrection ? (
        <Text style={styles.warning}>Adjunta imagen del contador del equipo (obligatorio).</Text>
      ) : null}
      <View style={styles.photoRow}>
        {draft.photoKeys.map((key) => (
          <View key={key} style={styles.thumb}>
            <Image source={{ uri: mediaObjectUrl(key), headers: photoHeaders }} style={styles.thumbImage} />
            {!busy ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quitar foto"
                style={styles.remove}
                onPress={() => onChange({ ...draft, photoKeys: draft.photoKeys.filter((k) => k !== key) })}
              >
                <Icon name="close" size={16} color="#fff" />
              </Pressable>
            ) : null}
          </View>
        ))}
        {draft.photoKeys.length < MAX_RECEIPT_PHOTOS ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={busy ? "Subiendo foto" : "Agregar foto"}
            disabled={busy}
            onPress={() => void pickPhotos()}
            style={({ pressed }) => [styles.addTile, pressed && !busy && styles.addTilePressed]}
          >
            <Icon name="add" size={28} color={busy ? stitch.surfaceContainerHigh : stitch.primary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const fieldLabel = { ...type.labelMd, fontWeight: "600" as const, color: stitch.onSurface };

const styles = StyleSheet.create({
  wrap: { gap: 12, width: "100%" },
  section: fieldLabel,
  hint: { ...type.labelMd, color: stitch.secondary },
  warning: { ...type.labelMd, color: stitch.primary, fontWeight: "600" },
  checkRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 6,
    cursor: "pointer",
  },
  checkRowPressed: { opacity: 0.85 },
  checkLabel: { ...type.labelMd, color: stitch.onSurface, flex: 1 },
  row: { flexDirection: "row", gap: 10, width: "100%" },
  field: { flex: 1, gap: 6, minWidth: 0 },
  fieldBlock: { gap: 6, width: "100%", alignSelf: "stretch" },
  label: fieldLabel,
  input: {
    ...type.bodyMd,
    borderWidth: 1,
    borderColor: stitch.surfaceContainerHigh,
    borderRadius: radius.sm,
    padding: 10,
    color: stitch.onSurface,
    minHeight: 44,
  },
  inputError: { borderColor: stitch.primary },
  fieldError: { ...type.labelSm, color: stitch.primary, fontWeight: "500" },
  textArea: { minHeight: 72, textAlignVertical: "top" },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, width: "100%", marginTop: 2 },
  thumb: { width: 88, height: 88, borderRadius: radius.sm, overflow: "hidden", backgroundColor: stitch.surfaceContainer },
  thumbImage: { width: "100%", height: "100%" },
  remove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#0009",
    alignItems: "center",
    justifyContent: "center",
  },
  addTile: {
    width: 88,
    height: 88,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: stitch.surfaceContainerHigh,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.surfaceContainerLow,
  },
  addTilePressed: { opacity: 0.75, borderColor: stitch.primary },
});
