import * as Google from "expo-auth-session/providers/google";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  beginGoogleSignInWeb,
  googleWebClientId,
  loadAuthProviders,
  signInWithGoogleIdToken,
} from "./google-sign-in";

const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

type Props = {
  disabled?: boolean;
  onSuccess: (token: string) => void | Promise<void>;
  onError: (message: string) => void;
};

export function GoogleSignInButton({ disabled, onSuccess, onError }: Props) {
  const [serverGoogle, setServerGoogle] = useState(false);
  const webClientId = googleWebClientId();

  const [, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: webClientId || undefined,
    androidClientId: (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || webClientId || "").trim() || undefined,
    iosClientId: (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || webClientId || "").trim() || undefined,
  });

  useEffect(() => {
    void loadAuthProviders().then((providers) => setServerGoogle(providers.google));
  }, []);

  useEffect(() => {
    if (!response || response.type !== "success") return;
    const idToken = response.params.id_token;
    if (!idToken) return;
    void (async () => {
      try {
        const token = await signInWithGoogleIdToken(idToken);
        await onSuccess(token);
      } catch (err) {
        onError(err instanceof Error ? err.message : "No se pudo entrar con Google");
      }
    })();
  }, [response, onSuccess, onError]);

  const visible = serverGoogle && (Platform.OS === "web" || Boolean(webClientId));
  if (!visible) return null;

  async function press() {
    if (disabled) return;
    try {
      if (Platform.OS === "web") {
        await beginGoogleSignInWeb();
        return;
      }
      if (!promptAsync) {
        onError("Google no está configurado en la app.");
        return;
      }
      await promptAsync();
    } catch (err) {
      onError(err instanceof Error ? err.message : "No se pudo abrir Google");
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.dividerRow}>
        <View style={styles.divider} />
        <Text style={styles.dividerText}>o</Text>
        <View style={styles.divider} />
      </View>
      <Pressable
        disabled={disabled}
        onPress={() => void press()}
        style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}
        accessibilityLabel="Continuar con Google"
      >
        <MaterialCommunityIcons name="google" size={22} color={INK} />
        <Text style={styles.buttonText}>Continuar con Google</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  divider: { flex: 1, height: 1, backgroundColor: "#e0e0e0" },
  dividerText: { color: MUTED, fontSize: 13 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "#d8d8d8",
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  pressed: { opacity: 0.92 },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 16, fontWeight: "600", color: INK },
});