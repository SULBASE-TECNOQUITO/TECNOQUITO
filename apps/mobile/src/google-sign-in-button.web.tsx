import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { beginGoogleSignInWeb, loadAuthProviders } from "./google-sign-in";

const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

type Props = {
  disabled?: boolean;
  onSuccess: (token: string) => void | Promise<void>;
  onError: (message: string) => void;
};

/** Web/PWA: redirect OAuth vía Better Auth; no usa expo-auth-session (exige webClientId al montar). */
export function GoogleSignInButton({ disabled, onError }: Props) {
  const [serverGoogle, setServerGoogle] = useState(false);

  useEffect(() => {
    void loadAuthProviders().then((providers) => setServerGoogle(providers.google));
  }, []);

  if (!serverGoogle) return null;

  async function press() {
    if (disabled) return;
    try {
      await beginGoogleSignInWeb();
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