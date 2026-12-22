import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { loadMe, postAuthRoute, updateMe, type Me } from "../src/api";
import { Card, OutlineButton, PrimaryButton, Screen } from "../src/chrome";
import { clearToken, readToken, rememberProfile } from "../src/session";
import { radius, space, stitch } from "../src/theme";

function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("+")) {
    const digits = trimmed.slice(1).replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) return null;
    return `+${digits}`;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

export default function CompletePhone() {
  const [me, setMe] = useState<Me | null>(null);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await readToken();
        if (!token) {
          router.replace("/");
          return;
        }
        const profile = await loadMe(token);
        if (cancelled) return;
        if (profile.requiresTermsAcceptance) {
          router.replace("/terms" as "/");
          return;
        }
        if (!profile.requiresPhone) {
          router.replace(postAuthRoute(profile, profile.role) as "/");
          return;
        }
        setMe(profile);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudo cargar tu perfil");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit() {
    if (!me || busy) return;
    setError("");
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setError("Escribe un número de celular válido (entre 8 y 15 dígitos).");
      return;
    }
    setBusy(true);
    try {
      const token = await readToken();
      if (!token) {
        router.replace("/");
        return;
      }
      const updated = await updateMe(token, { name: me.name, phone: normalized });
      rememberProfile({
        id: updated.id,
        role: updated.role,
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        image: updated.image,
      });
      router.replace(postAuthRoute({ ...updated, requiresPhone: false }, updated.role) as "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar tu celular");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await clearToken();
    router.replace("/");
  }

  return (
    <Screen title="Completa tu celular">
      <Card>
        <Text style={styles.subtitle}>
          Necesitamos tu número de celular para coordinar visitas técnicas e identificar tu cuenta de cliente.
        </Text>
        <Text style={styles.label}>Número de celular</Text>
        <TextInput
          keyboardType="phone-pad"
          placeholder="Ej: 0991234567 o +593991234567"
          placeholderTextColor={stitch.outline}
          value={phone}
          onChangeText={setPhone}
          editable={!loading && !busy}
          style={styles.input}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <PrimaryButton
            title={busy ? "Guardando..." : "Guardar y continuar"}
            onPress={() => void submit()}
            disabled={loading || busy}
          />
          <OutlineButton title="Cerrar sesión" onPress={() => void logout()} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: stitch.secondary,
    marginBottom: space.md,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: stitch.onSurface,
    marginBottom: space.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    backgroundColor: stitch.surfaceContainerLowest,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    fontSize: 16,
    color: stitch.onSurface,
    marginBottom: space.md,
  },
  error: {
    fontSize: 13,
    color: stitch.primary,
    marginBottom: space.sm,
    fontWeight: "600",
  },
  actions: {
    gap: space.sm,
    marginTop: space.xs,
  },
});
