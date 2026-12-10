import { useMemo, useState } from "react";
import { Image, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { Link, router, useLocalSearchParams } from "expo-router";
import { resetPasswordWithToken } from "../src/api";

const RED = "#e60012";
const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

export default function ResetPassword() {
  const params = useLocalSearchParams<{ token?: string | string[]; error?: string | string[] }>();
  const token = useMemo(() => {
    const raw = params.token;
    return (Array.isArray(raw) ? raw[0] : raw)?.trim() || "";
  }, [params.token]);
  const linkError = useMemo(() => {
    const raw = params.error;
    return (Array.isArray(raw) ? raw[0] : raw)?.trim() || "";
  }, [params.error]);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(linkError === "INVALID_TOKEN" ? "El enlace no es válido o ya venció." : "");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError("");
    setMessage("");
    if (!token) {
      setError("Falta el enlace de activación. Pide uno nuevo desde «olvidé mi contraseña».");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres");
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    setBusy(true);
    try {
      await resetPasswordWithToken(token, password);
      setMessage("Listo. Ya puedes entrar con tu correo y la nueva clave.");
      setTimeout(() => router.replace("/"), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la contraseña");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.bgLeft} pointerEvents="none" />
      <View style={styles.bgRight} pointerEvents="none" />
      <View style={styles.center}>
        <Image source={require("../assets/logo-tecnoquito.png")} style={styles.logo} resizeMode="contain" />
        <Text style={styles.title}>Definir contraseña</Text>
        <Text style={styles.note}>Elige tu clave para entrar a TecnoQuito.</Text>
        <TextInput
          secureTextEntry
          placeholder="Nueva contraseña"
          placeholderTextColor={MUTED}
          value={password}
          onChangeText={setPassword}
          style={styles.input}
        />
        <TextInput
          secureTextEntry
          placeholder="Confirmar contraseña"
          placeholderTextColor={MUTED}
          value={confirm}
          onChangeText={setConfirm}
          style={styles.input}
        />
        {message ? <Text style={styles.note}>{message}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={() => void submit()} style={styles.button} disabled={busy}>
          <Text style={styles.buttonText}>{busy ? "Guardando…" : "Guardar contraseña"}</Text>
        </Pressable>
        <Link href="/forgot-password" style={styles.link}>
          Pedir un enlace nuevo
        </Link>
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
