import { useState } from "react";
import { Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { Link } from "expo-router";
import { requestPasswordReset } from "../src/api";
import { TurnstileWidget, useTurnstileSiteKey } from "../src/turnstile-widget";

const RED = "#e60012";
const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const turnstileSiteKey = useTurnstileSiteKey();
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  async function submit() {
    setError("");
    setMessage("");
    if (turnstileSiteKey && !captchaToken) {
      setError("Completa la verificación anti-bots e inténtalo de nuevo.");
      return;
    }
    try {
      await requestPasswordReset(email.trim(), captchaToken || undefined);
      setMessage("Si el correo existe, enviamos el enlace para crear una clave nueva.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar");
    } finally {
      setCaptchaToken("");
      setCaptchaReset((value) => value + 1);
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.bgLeft} pointerEvents="none" />
      <View style={styles.bgRight} pointerEvents="none" />
      <View style={styles.center}>
        <Image source={require("../assets/logo-tecnoquito.png")} style={styles.logo} resizeMode="contain" />
        <Text style={styles.title}>Nueva clave</Text>
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="Correo electrónico"
          placeholderTextColor={MUTED}
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />
        {message ? <Text style={styles.note}>{message}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <TurnstileWidget
          siteKey={turnstileSiteKey}
          action="reset"
          resetKey={captchaReset}
          onToken={setCaptchaToken}
        />
        <Pressable onPress={() => void submit()} style={styles.button}>
          <Text style={styles.buttonText}>Enviar enlace</Text>
        </Pressable>
        <Link href="/" style={styles.link}>
          Volver a entrar
        </Link>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fafafa", justifyContent: "center", padding: 24 },
  bgLeft: { position: "absolute", top: 0, bottom: 0, left: 0, width: "18%", backgroundColor: "rgba(230,0,18,0.06)" },
  bgRight: { position: "absolute", top: 0, bottom: 0, right: 0, width: "14%", backgroundColor: "rgba(183,0,12,0.04)" },
  center: { width: "100%", maxWidth: 380, alignSelf: "center", gap: 12, alignItems: "center" },
  logo: { width: "100%", height: 110 },
  title: { fontSize: 24, fontWeight: "700", color: INK },
  note: { color: MUTED, fontSize: 14, textAlign: "center" },
  input: {
    width: "100%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    fontSize: 16,
    color: INK,
  },
  error: { color: "#b7000c", fontWeight: "600", textAlign: "center" },
  button: { width: "100%", backgroundColor: RED, borderRadius: 999, paddingVertical: 15, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  link: { color: INK, fontWeight: "600", paddingVertical: 8 },
});
