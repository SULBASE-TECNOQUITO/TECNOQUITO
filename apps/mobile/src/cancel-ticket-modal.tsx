import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Icon, OutlineButton, PrimaryButton } from "./chrome";
import { cardShadow, radius, space, stitch, type } from "./theme";

const PRESET_REASONS = [
  "Cliente ya no requiere el servicio",
  "Solicitud duplicada",
  "No se pudo contactar al cliente",
  "Equipo reemplazado o dado de baja",
  "Falta de repuesto / insumo",
  "Otro",
] as const;

async function copyToClipboard(text: string): Promise<boolean> {
  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fallback abajo */
    }
  }
  if (Platform.OS === "web" && typeof document !== "undefined") {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function CancelTicketModal({
  visible,
  ticketNumber,
  companyName,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  ticketNumber: string;
  companyName: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [selectedReason, setSelectedReason] = useState<string>("");
  const [customReason, setCustomReason] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [copied, setCopied] = useState(false);

  const expectedName = companyName.trim() || ticketNumber.trim();

  useEffect(() => {
    if (!visible) return;
    setSelectedReason("");
    setCustomReason("");
    setConfirmText("");
    setCopied(false);
  }, [visible]);

  const finalReason =
    selectedReason === "Otro" ? customReason.trim() : selectedReason.trim();
  const nameMatches =
    confirmText.trim().toLowerCase() === expectedName.toLowerCase();
  const canConfirm = Boolean(finalReason) && nameMatches && !busy;

  async function handleCopy() {
    const ok = await copyToClipboard(expectedName);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.head}>
              <Text style={styles.title}>Cancelar {ticketNumber}</Text>
              <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Cerrar">
                <Icon name="close" size={22} color={stitch.secondary} />
              </Pressable>
            </View>

            <View style={styles.warningBox}>
              <Icon name="warning-amber" size={20} color={stitch.primary} />
              <Text style={styles.warningText}>
                Esta acción es permanente. Al cancelar esta solicitud no se podrá volver a recuperar.
              </Text>
            </View>

            <Text style={styles.label}>Motivo de cancelación</Text>
            <View style={styles.reasons}>
              {PRESET_REASONS.map((reason) => {
                const active = selectedReason === reason;
                return (
                  <Pressable
                    key={reason}
                    onPress={() => setSelectedReason(reason)}
                    style={[styles.reasonChip, active && styles.reasonChipActive]}
                  >
                    <Text style={[styles.reasonText, active && styles.reasonTextActive]}>{reason}</Text>
                  </Pressable>
                );
              })}
            </View>

            {selectedReason === "Otro" ? (
              <TextInput
                value={customReason}
                onChangeText={setCustomReason}
                placeholder="Escribe el motivo…"
                placeholderTextColor={stitch.secondary}
                style={styles.input}
                maxLength={250}
              />
            ) : null}

            <Text style={styles.label}>
              Escribe el nombre de la empresa/cliente para confirmar:
            </Text>
            <View style={styles.copyRow}>
              <Text style={styles.expectedName} selectable numberOfLines={2}>
                {expectedName}
              </Text>
              <Pressable onPress={() => void handleCopy()} style={styles.copyBtn} accessibilityRole="button">
                <Icon name={copied ? "check" : "content-copy"} size={16} color={stitch.primary} />
                <Text style={styles.copyBtnText}>{copied ? "Copiado" : "Copiar"}</Text>
              </Pressable>
            </View>
            <TextInput
              value={confirmText}
              onChangeText={setConfirmText}
              placeholder={expectedName}
              placeholderTextColor={stitch.secondary}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <OutlineButton title="Volver" onPress={onClose} />
              <PrimaryButton
                title={busy ? "Cancelando…" : "Cancelar solicitud"}
                onPress={() => onConfirm(finalReason)}
                disabled={!canConfirm}
              />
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
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: space.md,
  },
  sheet: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "90%",
    backgroundColor: stitch.surfaceContainerLowest,
    borderRadius: radius.lg,
    ...cardShadow,
  },
  content: { padding: space.lg, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { ...type.headlineMd, color: stitch.onSurface },
  warningBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: stitch.errorContainer,
  },
  warningText: { ...type.bodyMd, color: stitch.primary, flex: 1, fontWeight: "600" },
  label: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", marginTop: 4 },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reasonChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    backgroundColor: stitch.surfaceContainerLowest,
  },
  reasonChipActive: {
    borderColor: stitch.primary,
    backgroundColor: stitch.errorContainer,
  },
  reasonText: { ...type.labelMd, color: stitch.secondary },
  reasonTextActive: { color: stitch.primary, fontWeight: "700" },
  copyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLow,
  },
  expectedName: { ...type.labelMd, color: stitch.onSurface, fontWeight: "700", flex: 1 },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
  },
  copyBtnText: { ...type.labelSm, color: stitch.primary, fontWeight: "700" },
  input: {
    backgroundColor: stitch.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.18)",
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    ...type.bodyMd,
    color: stitch.onSurface,
  },
  error: { ...type.bodyMd, color: stitch.error, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 10, marginTop: 6 },
});
