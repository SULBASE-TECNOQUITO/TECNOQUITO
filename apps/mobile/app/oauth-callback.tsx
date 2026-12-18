import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { homeFor, isAuthError, loadMe, loadSession } from "../src/api";
import { EmptyPanda } from "../src/empty-panda";
import { bearerFromOAuthSession } from "../src/google-sign-in";
import { clearToken, rememberProfile, saveToken } from "../src/session";

const oauthIncomplete =
  "No se completó el inicio de sesión con tu cuenta. Vuelve al inicio e inténtalo de nuevo.";

export default function OAuthCallback() {
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const token = await bearerFromOAuthSession();
        if (!token) {
          setError(oauthIncomplete);
          return;
        }
        await saveToken(token);
        const session = await loadSession(token);
        rememberProfile(session);
        const me = await loadMe(token).catch(() => null);
        router.replace((me?.requiresTermsAcceptance ? "/terms" : homeFor(session.role)) as "/");
      } catch (err) {
        if (isAuthError(err)) await clearToken();
        setError(err instanceof Error ? err.message : "No se pudo entrar");
      }
    })();
  }, []);

  return (
    <View style={styles.wrap}>
      {error ? (
        <>
          <EmptyPanda sad bare title={error} />
          <Text style={styles.link} onPress={() => router.replace("/")} accessibilityRole="link">
            Volver al inicio
          </Text>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" />
          <Text style={styles.hint}>Completando tu acceso…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  hint: { fontSize: 15, color: "#4a4a4a" },
  link: { fontSize: 15, color: "#006ee7", fontWeight: "600", marginTop: 8 },
});