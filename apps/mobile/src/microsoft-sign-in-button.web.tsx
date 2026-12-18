import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { beginSocialSignInWeb, loadAuthProviders } from "./google-sign-in";

const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

type Props = {
  disabled?: boolean;
  onError: (message: string) => void;
};

export function MicrosoftSignInButton({ disabled, onError }: Props) {
  const [serverMicrosoft, setServerMicrosoft] = useState(false);

  useEffect(() => {
    void loadAuthProviders().then((providers) => setServerMicrosoft(providers.microsoft));
  }, []);

  if (!serverMicrosoft) return null;

  async function press() {
    if (disabled) return;
    try {
      await beginSocialSignInWeb("microsoft");
    } catch (err) {
      onError(err instanceof Error ? err.message : "No se pudo abrir Microsoft");
    }
  }

  return (
    <Pressable
      disabled={disabled}
      onPress={() => void press()}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}
      accessibilityLabel="Continuar con Microsoft"
    >
      <MaterialCommunityIcons name="microsoft" size={22} color="#0078d4" />
      <Text style={styles.buttonText}>Continuar con Microsoft</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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