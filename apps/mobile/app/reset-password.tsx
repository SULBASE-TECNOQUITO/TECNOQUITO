import { useMemo, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, router, useLocalSearchParams } from "expo-router";
import { resetPasswordWithToken } from "../src/api";
import { evaluatePassword, FieldError, PasswordField, PasswordStrengthPanel } from "../src/password-rules";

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
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [touched, setTouched] = useState<{ password?: boolean; confirm?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(linkError === "INVALID_TOKEN" ? "El enlace no es válido o ya venció." : "");
  const [busy, setBusy] = useState(false);

  const evalPwd = evaluatePassword(password);
  const passwordError =
    (touched.password || submitted) && !evalPwd.allPassed ? evalPwd.firstMissingMessage : null;
  const confirmError =
    (touched.confirm || submitted) && confirm !== password ? "Las contraseñas no coinciden." : null;

  async function submit() {
    setError("");
    setMessage("");
    setSubmitted(true);
    if (!token) {
      setError("Falta el enlace de activación. Pide uno nuevo desde «olvidé mi contraseña».");
      return;
    }
    if (!evalPwd.allPassed || password !== confirm) {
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
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.center}>
            <Image source={require("../assets/logo-tecnoquito.png")} style={styles.logo} resizeMode="contain" />
            <Text style={styles.title}>Definir contraseña</Text>
            <Text style={styles.note}>Elige tu clave para entrar a TecnoQuito.</Text>
            <View style={styles.passwordAnchor}>
              <PasswordStrengthPanel password={password} visible={passwordFocused} />
              <PasswordField
                value={password}
                onChangeText={setPassword}
                placeholder="Nueva contraseña"
                visible={showPassword}
                onToggleVisible={() => setShowPassword((value) => !value)}
                toggleLabel={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                hasError={Boolean(passwordError)}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => {
                  setPasswordFocused(false);
                  setTouched((prev) => ({ ...prev, password: true }));
                }}
              />
            </View>
            <FieldError message={passwordError} />
            <PasswordField
              value={confirm}
              onChangeText={setConfirm}
              placeholder="Confirmar contraseña"
              visible={showConfirm}
              onToggleVisible={() => setShowConfirm((value) => !value)}
              toggleLabel={showConfirm ? "Ocultar confirmación" : "Mostrar confirmación"}
              hasError={Boolean(confirmError)}
              onBlur={() => setTouched((prev) => ({ ...prev, confirm: true }))}
            />
            <FieldError message={confirmError} />
            {message ? <Text style={styles.note}>{message}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              onPress={() => void submit()}
              style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}
              disabled={busy}
            >
              <Text style={styles.buttonText}>{busy ? "Guardando…" : "Guardar contraseña"}</Text>
            </Pressable>
            <Link href="/forgot-password" style={styles.link}>
              Pedir un enlace nuevo
            </Link>
            <Link href="/" style={styles.link}>
              Volver a entrar
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fafafa" },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24 },
  bgLeft: { position: "absolute", top: 0, bottom: 0, left: 0, width: "18%", backgroundColor: "rgba(230,0,18,0.06)" },
  bgRight: { position: "absolute", top: 0, bottom: 0, right: 0, width: "14%", backgroundColor: "rgba(183,0,12,0.04)" },
  center: { width: "100%", maxWidth: 380, alignSelf: "center", gap: 12, alignItems: "center" },
  logo: { width: "100%", height: 110 },
  title: { fontSize: 24, fontWeight: "700", color: INK },
  note: { color: MUTED, fontSize: 14, textAlign: "center" },
  passwordAnchor: { width: "100%", position: "relative", zIndex: 50 },
  error: { color: "#b7000c", fontWeight: "600", textAlign: "center" },
  button: { width: "100%", backgroundColor: RED, borderRadius: 999, paddingVertical: 15, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  pressed: { opacity: 0.9 },
  disabled: { opacity: 0.6 },
  link: { color: INK, fontWeight: "600", paddingVertical: 8 },
});
