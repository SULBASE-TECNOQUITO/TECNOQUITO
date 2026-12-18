import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { homeFor, isAuthError, loadMe, loadSession } from "../src/api";
import { bearerFromOAuthSession } from "../src/google-sign-in";
import { clearToken, rememberProfile, saveToken } from "../src/session";

export default function OAuthCallback() {
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const token = await bearerFromOAuthSession();
        if (!token) {
          setError("No se completó el inicio de sesión con Google. Vuelve a intentar.");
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
          <Text style={styles.error}>{error}</Text>
          <Text style={styles.link} onPress={() => router.replace("/")}>
            Volver al inicio
          </Text>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" />
          <Text style={styles.hint}>Completando acceso con Google…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  hint: { fontSize: 15, color: "#4a4a4a" },
  error: { fontSize: 15, color: "#b7000c", textAlign: "center" },
  link: { fontSize: 15, color: "#006ee7", fontWeight: "600" },
});