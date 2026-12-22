import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { acceptMyTerms, loadMe, loadTerms, postAuthRoute, type Me } from "../src/api";
import { clearToken, readToken } from "../src/session";
import { Card, OutlineButton, PrimaryButton, Screen } from "../src/chrome";
import { radius, space, stitch } from "../src/theme";

export default function TermsAcceptance() {
  const [me, setMe] = useState<Me | null>(null);
  const [content, setContent] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptLocation, setAcceptLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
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
        const [profile, terms] = await Promise.all([loadMe(token), loadTerms(token)]);
        if (cancelled) return;
        if (!profile.requiresTermsAcceptance) {
          router.replace(postAuthRoute(profile, profile.role) as "/");
          return;
        }
        setMe(profile);
        setContent(terms.content);
        if (profile.locationConsentAt) setAcceptLocation(true);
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

  const isTech = me?.role === "technician";
  const canContinue = acceptTerms && (!isTech || acceptLocation) && !busy && !loading;

  async function submit() {
    if (!canContinue || !me) return;
    setError("");
    setBusy(true);
    try {
      const token = await readToken();
      if (!token) {
        router.replace("/");
        return;
      }
      await acceptMyTerms(token, {
        acceptTerms: true,
        ...(isTech ? { acceptLocation: true } : {}),
      });
      router.replace(postAuthRoute({ ...me, requiresTermsAcceptance: false }, me.role) as "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la aceptación");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await clearToken();
    router.replace("/");
  }

  return (
    <Screen title="Términos y condiciones">
      <Card>
        <Text style={styles.subtitle}>
          Antes de continuar, revisa y acepta los términos de uso y la política de privacidad de TecnoQuito.
        </Text>
        <ScrollView style={styles.termsBox} nestedScrollEnabled>
          <Text style={styles.termsText}>{loading ? "Cargando..." : content}</Text>
        </ScrollView>

        <Pressable style={styles.checkRow} onPress={() => setAcceptTerms((v) => !v)}>
          <MaterialIcons
            name={acceptTerms ? "check-box" : "check-box-outline-blank"}
            size={24}
            color={acceptTerms ? stitch.primary : stitch.secondary}
          />
          <Text style={styles.checkLabel}>
            Acepto los Términos de Uso y la Política de Privacidad de TecnoQuito.
          </Text>
        </Pressable>

        {isTech ? (
          <Pressable style={styles.checkRow} onPress={() => setAcceptLocation((v) => !v)}>
            <MaterialIcons
              name={acceptLocation ? "check-box" : "check-box-outline-blank"}
              size={24}
              color={acceptLocation ? stitch.primary : stitch.secondary}
            />
            <Text style={styles.checkLabel}>
              Autorizo el registro de mi ubicación GPS durante la jornada para asignación y seguimiento de rutas.
            </Text>
          </Pressable>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actions}>
          <PrimaryButton
            title={busy ? "Guardando..." : "Aceptar y continuar"}
            onPress={() => void submit()}
            disabled={!canContinue}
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
    color: stitch.secondary,
    lineHeight: 20,
    marginBottom: space.sm,
  },
  termsBox: {
    maxHeight: 320,
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    borderRadius: radius.md,
    padding: space.md,
    backgroundColor: stitch.surface,
    marginBottom: space.md,
  },
  termsText: {
    fontSize: 13,
    color: stitch.onSurface,
    lineHeight: 20,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: space.sm,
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
  actions: {
    gap: space.sm,
    marginTop: space.sm,
  },
});
