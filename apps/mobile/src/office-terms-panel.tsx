import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { loadTerms, updateTerms } from "./api";
import { Card, Icon, OutlineButton, PrimaryButton } from "./chrome";
import { askDiscard } from "./leave-guard";
import { readToken } from "./session";
import { space, stitch, type } from "./theme";

export function OfficeTermsPanel({ onCancel }: { onCancel: () => void }) {
  const [content, setContent] = useState("");
  const [baseline, setBaseline] = useState("");
  const [version, setVersion] = useState("");
  const [requireReacceptance, setRequireReacceptance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const dirty = useMemo(
    () => content !== baseline || requireReacceptance,
    [content, baseline, requireReacceptance],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await readToken();
        if (!token) return;
        const doc = await loadTerms(token);
        if (cancelled) return;
        setContent(doc.content);
        setBaseline(doc.content);
        setVersion(doc.version);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudieron cargar los términos");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    setError("");
    setSavedMsg("");
    setSaving(true);
    try {
      const token = await readToken();
      if (!token) return;
      const updated = await updateTerms(token, { content, requireReacceptance });
      setVersion(updated.version);
      setBaseline(updated.content);
      setContent(updated.content);
      setRequireReacceptance(false);
      setSavedMsg("Términos y condiciones guardados.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los cambios");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel() {
    if (dirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    onCancel();
  }

  return (
    <Card>
      <Text style={styles.sectionTitle}>Términos y condiciones</Text>
      <Text style={styles.help}>Versión vigente: {version || "—"}</Text>
      <Text style={styles.fieldLabel}>Texto mostrado a los usuarios al ingresar por primera vez</Text>
      <TextInput
        style={styles.input}
        multiline
        textAlignVertical="top"
        editable={!loading && !saving}
        value={content}
        onChangeText={setContent}
        placeholder="Escribe aquí los términos de uso y política de privacidad..."
        placeholderTextColor={stitch.secondary}
      />

      <Pressable style={styles.checkRow} onPress={() => setRequireReacceptance((v) => !v)}>
        <Icon
          name={requireReacceptance ? "check-box" : "check-box-outline-blank"}
          size={24}
          color={requireReacceptance ? stitch.primary : stitch.secondary}
        />
        <Text style={styles.checkLabel}>
          Solicitar que todos los usuarios vuelvan a aceptar estos términos al ingresar.
        </Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {savedMsg ? <Text style={styles.saved}>{savedMsg}</Text> : null}

      <View style={styles.actions}>
        <OutlineButton title="Cancelar" onPress={() => void handleCancel()} />
        <PrimaryButton
          title={saving ? "Guardando…" : "Guardar"}
          onPress={() => void save()}
          disabled={loading || saving || content.trim().length < 20}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { ...type.headlineMd, color: stitch.onSurface },
  help: { ...type.bodyMd, color: stitch.secondary, marginBottom: space.sm },
  fieldLabel: { ...type.labelSm, color: stitch.secondary, letterSpacing: 0.2, marginBottom: space.sm },
  input: {
    minHeight: 280,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    fontSize: 16,
    color: stitch.onSurface,
    lineHeight: 22,
    marginBottom: space.md,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: space.md,
  },
  checkLabel: {
    flex: 1,
    ...type.bodyMd,
    color: stitch.onSurface,
  },
  error: { ...type.bodyMd, color: stitch.error, marginBottom: space.sm },
  saved: { ...type.bodyMd, color: stitch.successText, marginBottom: space.sm },
  actions: { gap: space.sm, marginTop: 4 },
});
