import { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link } from "expo-router";
import { signUp } from "../src/api";
import { evaluatePassword, FieldError, PasswordField, PasswordStrengthPanel } from "../src/password-rules";
import { TurnstileWidget, useTurnstileSiteKey } from "../src/turnstile-widget";

const RED = "#e60012";
const INK = "#1a1c1c";
const MUTED = "#6b6b6b";

export default function SignUp() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; password?: boolean; confirm?: boolean }>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const turnstileSiteKey = useTurnstileSiteKey();
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  const trimmedName = name.trim();
  const trimmedEmail = email.trim().toLowerCase();
  const evalPwd = evaluatePassword(password);

  const nameError =
    (touched.name || submitted) && trimmedName.length < 2 ? "Escribe tu nombre completo." : null;
  const emailError =
    (touched.email || submitted) && (!trimmedEmail.includes("@") || !trimmedEmail.includes("."))
      ? "Escribe un correo electrónico válido."
      : null;
  const passwordError =
    (touched.password || submitted) && !evalPwd.allPassed ? evalPwd.firstMissingMessage : null;
  const confirmError =
    (touched.confirm || submitted) && confirmPassword !== password ? "Las contraseñas no coinciden." : null;

  async function submit() {
    setError("");
    setSubmitted(true);
    if (
      trimmedName.length < 2 ||
      !trimmedEmail.includes("@") ||
      !trimmedEmail.includes(".") ||
      !evalPwd.allPassed ||
      password !== confirmPassword
    ) {
      return;
    }

    if (turnstileSiteKey && !captchaToken) {
      setError("Completa la verificación anti-bots e inténtalo de nuevo.");
      return;
    }

    setBusy(true);
    try {
      await signUp({
        name: trimmedName,
        email: trimmedEmail,
        password,
        captchaToken: captchaToken || undefined,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta");
      setCaptchaToken("");
      setCaptchaReset((value) => value + 1);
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
            <Text style={styles.title}>Crear cuenta</Text>
            {done ? (
              <>
                <Text style={styles.note}>
                  Si el correo {trimmedEmail} es nuevo, enviamos un enlace de verificación para activar tu cuenta. Si ya
                  tenías cuenta, inicia sesión o usa «¿Olvidaste tu contraseña?».
                </Text>
                <Link href="/" style={styles.primaryLink}>
                  Volver a entrar
                </Link>
              </>
            ) : (
              <>
                <TextInput
                  autoCapitalize="words"
                  placeholder="Nombre completo"
                  placeholderTextColor={MUTED}
                  value={name}
                  onChangeText={setName}
                  onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                  style={[styles.input, nameError && styles.inputError]}
                />
                <FieldError message={nameError} />
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  placeholder="Correo electrónico"
                  placeholderTextColor={MUTED}
                  value={email}
                  onChangeText={setEmail}
                  onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                  style={[styles.input, emailError && styles.inputError]}
                />
                <FieldError message={emailError} />
                <View style={styles.passwordAnchor}>
                  <PasswordStrengthPanel password={password} visible={passwordFocused} />
                  <PasswordField
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Contraseña"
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
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Confirmar contraseña"
                  visible={showConfirmPassword}
                  onToggleVisible={() => setShowConfirmPassword((value) => !value)}
                  toggleLabel={showConfirmPassword ? "Ocultar confirmación" : "Mostrar confirmación"}
                  hasError={Boolean(confirmError)}
                  onBlur={() => setTouched((prev) => ({ ...prev, confirm: true }))}
                />
                <FieldError message={confirmError} />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <TurnstileWidget
                  siteKey={turnstileSiteKey}
                  action="signup"
                  resetKey={captchaReset}
                  onToken={setCaptchaToken}
                />
                <Pressable
                  onPress={() => void submit()}
                  disabled={busy}
                  style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}
                >
                  <Text style={styles.buttonText}>{busy ? "Creando cuenta…" : "Crear cuenta"}</Text>
                </Pressable>
                <Link href="/" style={styles.link}>
                  Ya tengo cuenta · Entrar
                </Link>
              </>
            )}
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
  note: { color: MUTED, fontSize: 14, textAlign: "center", lineHeight: 20 },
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
  inputError: {
    borderColor: RED,
    borderWidth: 1.5,
  },
  passwordAnchor: { width: "100%", position: "relative", zIndex: 50 },
  error: { color: "#b7000c", fontWeight: "600", textAlign: "center" },
  button: { width: "100%", backgroundColor: RED, borderRadius: 999, paddingVertical: 15, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  pressed: { opacity: 0.9 },
  disabled: { opacity: 0.6 },
  link: { color: INK, fontWeight: "600", paddingVertical: 8 },
  primaryLink: { color: RED, fontWeight: "700", fontSize: 16, paddingVertical: 10 },
});
