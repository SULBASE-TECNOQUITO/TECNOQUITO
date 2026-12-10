import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { loadTerms, updateTerms } from "../../src/api";
import { readToken } from "../../src/session";
import { Card, OutlineButton, PrimaryButton, Screen } from "../../src/chrome";
import { radius, space, stitch } from "../../src/theme";

export default function OfficeTermsEditor() {
  const [content, setContent] = useState("");
  const [version, setVersion] = useState("");
  const [requireReacceptance, setRequireReacceptance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await readToken();
        if (!token) return;
        const doc = await loadTerms(token);
        if (cancelled) return;
        setContent(doc.content);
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
      setRequireReacceptance(false);
      setSavedMsg("Términos y condiciones guardados.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los cambios");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title="Términos y condiciones">
      <Card>
        <Text style={styles.meta}>Versión vigente: {version || "—"}</Text>
        <Text style={styles.label}>Texto mostrado a los usuarios al ingresar por primera vez</Text>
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
          <MaterialIcons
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
          <PrimaryButton
            title={saving ? "Guardando..." : "Guardar cambios"}
            onPress={() => void save()}
            disabled={loading || saving || content.trim().length < 20}
          />
          <OutlineButton title="Volver" onPress={() => router.back()} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: {
    fontSize: 12,
    color: stitch.secondary,
    marginBottom: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: stitch.onSurface,
    marginBottom: space.sm,
  },
  input: {
    minHeight: 280,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 13,
    color: stitch.onSurface,
    backgroundColor: stitch.surface,
    lineHeight: 20,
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
    fontSize: 14,
    color: stitch.onSurface,
    lineHeight: 20,
  },
  error: {
    color: stitch.error,
    fontSize: 13,
    marginBottom: space.sm,
  },
  saved: {
    color: stitch.successText,
    fontSize: 13,
    marginBottom: space.sm,
  },
  actions: {
    gap: space.sm,
  },
});
