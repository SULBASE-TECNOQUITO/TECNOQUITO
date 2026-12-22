import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  StyleSheet,
} from "react-native";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { Link, router, useLocalSearchParams } from "expo-router";
import { isAuthError, loadMe, loadSession, postAuthRoute, signIn } from "../src/api";
import { clearToken, readToken, rememberProfile, saveToken } from "../src/session";
import { BrandBoot, markBrandBootShown } from "../src/brand-boot";
import { GoogleSignInButton } from "../src/google-sign-in-button";
import { MicrosoftSignInButton } from "../src/microsoft-sign-in-button";
import { TurnstileWidget, useTurnstileSiteKey } from "../src/turnstile-widget";

const RED = "#e60012";
const RED_DEEP = "#b7000c";
const INK = "#1a1c1c";
const MUTED = "#6b6b6b";
const SPLASH_MS = 2200;

function hasSavedTokenSync(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  try {
    return Boolean(window.localStorage.getItem("tecnoquito.session"));
  } catch {
    return false;
  }
}

function isStandalonePwa(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function defaultInstallPlatform(): "ios" | "android" {
  if (Platform.OS !== "web" || typeof window === "undefined") return "android";
  const ua = window.navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1);
  return ios ? "ios" : "android";
}

export default function Login() {
  const params = useLocalSearchParams<{ emailChanged?: string | string[] }>();
  const emailChanged =
    (Array.isArray(params.emailChanged) ? params.emailChanged[0] : params.emailChanged) === "1";
  const turnstileSiteKey = useTurnstileSiteKey();
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [isStandalone, setIsStandalone] = useState(isStandalonePwa);
  const [guideTab, setGuideTab] = useState<"ios" | "android">(defaultInstallPlatform);
  const [installHint, setInstallHint] = useState("");
  const [hasSaved] = useState(hasSavedTokenSync);
  const [showFormTimer, setShowForm] = useState(hasSaved);
  // Mientras se revisa si ya hay sesión guardada, se mantiene el emblema y no se muestra el formulario.
  const [restoring, setRestoring] = useState(true);
  const showForm = showFormTimer && !restoring;
  const splashOpacity = useRef(new Animated.Value(hasSaved ? 0 : 1)).current;
  const splashScale = useRef(new Animated.Value(hasSaved ? 1 : 0.72)).current;
  const formOpacity = useRef(new Animated.Value(hasSaved ? 1 : 0)).current;
  const formTranslate = useRef(new Animated.Value(hasSaved ? 0 : 18)).current;

  useEffect(() => {
    if (hasSaved) return;
    markBrandBootShown();
    const intro = Animated.parallel([
      Animated.sequence([
        Animated.timing(splashScale, {
          toValue: 1.08,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(splashScale, {
          toValue: 1,
          duration: 500,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: false,
        }),
      ]),
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 450,
        delay: SPLASH_MS - 450,
        easing: Easing.in(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(formOpacity, {
        toValue: 1,
        duration: 520,
        delay: SPLASH_MS - 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(formTranslate, {
        toValue: 0,
        duration: 520,
        delay: SPLASH_MS - 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);
    intro.start();
    const reveal = setTimeout(() => setShowForm(true), SPLASH_MS);
    return () => {
      clearTimeout(reveal);
      intro.stop();
    };
  }, [formOpacity, formTranslate, splashOpacity, splashScale]);

  useEffect(() => {
    // Al abrir la app (o la PWA) con una sesión guardada, entra directo a su pantalla.
    let cancelled = false;
    void (async () => {
      try {
        const token = await readToken();
        if (!token) return;
        const session = await loadSession(token);
        if (cancelled) return;
        rememberProfile(session);
        const me = await loadMe(token).catch(() => null);
        if (cancelled) return;
        router.replace(postAuthRoute(me, session.role) as "/");
      } catch (err) {
        // Solo se borra la sesión si el servidor dice que ya no vale; sin red se conserva.
        if (isAuthError(err)) await clearToken();
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const standalone = isStandalonePwa();
    if (standalone) {
      setIsStandalone(true);
    }
    const onInstalled = () => {
      setIsStandalone(true);
      setInstallHint("");
    };
    window.addEventListener("tq-installed", onInstalled);
    return () => window.removeEventListener("tq-installed", onInstalled);
  }, []);

  async function install() {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const w = window as unknown as {
      __tqInstallPrompt?: (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null;
    };
    const deferred = w.__tqInstallPrompt;
    if (deferred) {
      // Android/Chrome/Edge: abre el diálogo real de instalación.
      w.__tqInstallPrompt = null;
      try {
        await deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice.outcome === "accepted") {
          setIsStandalone(true);
          setInstallHint("");
        } else {
          setInstallHint("Instalación cancelada. Puedes volver a tocar Descargar cuando quieras.");
        }
      } catch {
        setInstallHint("Usa el menú ⋮ de Chrome y elige «Instalar aplicación».");
      }
      return;
    }
    setInstallHint("Abre esta página en Chrome y toca el menú ⋮ → «Instalar aplicación».");
  }

  async function finishSignIn(token: string) {
    await saveToken(token);
    const session = await loadSession(token);
    rememberProfile(session);
    const me = await loadMe(token).catch(() => null);
    router.replace(postAuthRoute(me, session.role) as "/");
  }

  async function submit() {
    setError("");
    if (turnstileSiteKey && !captchaToken) {
      setError("Completa la verificación anti-bots e inténtalo de nuevo.");
      return;
    }
    setBusy(true);
    try {
      const token = await signIn(email.trim(), password, captchaToken || undefined);
      await finishSignIn(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo entrar");
      setCaptchaToken("");
      setCaptchaReset((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  async function onGoogleToken(token: string) {
    setError("");
    setBusy(true);
    try {
      await finishSignIn(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo entrar");
    } finally {
      setBusy(false);
    }
  }

  if (restoring && hasSaved) {
    return <BrandBoot />;
  }

  return (
    <View style={styles.root}>
      <View style={styles.bgLeft} pointerEvents="none" />
      <View style={styles.bgRight} pointerEvents="none" />
      {showForm ? null : (
        <Animated.View
          pointerEvents="none"
          style={[styles.splash, { opacity: splashOpacity, transform: [{ scale: splashScale }] }]}
        >
          <Image source={require("../assets/favicon-emblem.png")} style={styles.splashIcon} resizeMode="contain" />
        </Animated.View>
      )}
      <Animated.View
        pointerEvents={showForm ? "auto" : "none"}
        style={[styles.flex, { opacity: formOpacity, transform: [{ translateY: formTranslate }] }]}
      >
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.center}>
            <Image source={require("../assets/logo-tecnoquito.png")} style={styles.logo} resizeMode="contain" />
            <View style={styles.form}>
              {emailChanged ? (
                <Text style={styles.notice}>Tu correo fue actualizado. Inicia sesión con tu nuevo correo si hace falta.</Text>
              ) : null}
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
              <View>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry={!showPassword}
                  placeholder="Contraseña"
                  placeholderTextColor={MUTED}
                  value={password}
                  onChangeText={setPassword}
                  style={[styles.input, styles.password]}
                />
                <Pressable
                  onPress={() => setShowPassword((value) => !value)}
                  style={styles.eye}
                  accessibilityLabel={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  <MaterialIcons name={showPassword ? "visibility-off" : "visibility"} size={22} color={MUTED} />
                </Pressable>
              </View>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                action="login"
                resetKey={captchaReset}
                onToken={setCaptchaToken}
              />
              <Pressable
                onPress={() => void submit()}
                disabled={busy}
                style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}
              >
                <Text style={styles.buttonText}>{busy ? "Entrando…" : "Entrar"}</Text>
              </Pressable>
              <GoogleSignInButton
                disabled={busy}
                onSuccess={onGoogleToken}
                onError={(message) => setError(message)}
              />
              <MicrosoftSignInButton disabled={busy} onError={(message) => setError(message)} />
              <Link href="/forgot-password" style={styles.link}>
                ¿Olvidaste tu contraseña?
              </Link>
              <Link href="/sign-up" style={styles.link}>
                Crear cuenta
              </Link>
            </View>

            {Platform.OS === "web" && !isStandalone ? (
              <View style={styles.installRow}>
                <Text style={styles.installLabel}>Descargar app:</Text>
                <View style={styles.logoButtons}>
                  <Pressable
                    onPress={() => router.push("/instalar?os=android" as "/")}
                    style={({ pressed }) => [styles.logoBtn, pressed && styles.pressed]}
                    accessibilityLabel="Instalar en Android"
                  >
                    <MaterialCommunityIcons name="android" size={26} color="#3DDC84" />
                  </Pressable>
                  <Pressable
                    onPress={() => router.push("/instalar?os=ios" as "/")}
                    style={({ pressed }) => [styles.logoBtn, pressed && styles.pressed]}
                    accessibilityLabel="Instalar en Apple"
                  >
                    <MaterialCommunityIcons name="apple" size={26} color={INK} />
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fafafa" },
  flex: { flex: 1 },
  bgLeft: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: "18%",
    backgroundColor: "rgba(230,0,18,0.06)",
  },
  bgRight: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: "14%",
    backgroundColor: "rgba(183,0,12,0.04)",
  },
  banner: {
    backgroundColor: RED,
    paddingHorizontal: 12,
    paddingVertical: 10,
    zIndex: 20,
    gap: 6,
  },
  splash: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  splashIcon: { width: 160, height: 108 },
  bannerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  installHint: { color: "#fff", fontSize: 12 },
  bannerLabel: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" },
  download: { backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  downloadText: { color: RED, fontSize: 13, fontWeight: "700" },
  close: { color: "#fff", fontSize: 22, width: 32, textAlign: "center" },
  scroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 24 },
  center: { alignItems: "center", gap: 28, width: "100%" },
  logo: { width: "100%", maxWidth: 520, height: 110 },
  form: { width: "100%", maxWidth: 380, gap: 10 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(183,0,12,0.14)",
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    fontSize: 16,
    color: INK,
  },
  password: { paddingRight: 48 },
  eye: { position: "absolute", right: 12, top: 14 },
  eyeText: { fontSize: 18, color: MUTED },
  notice: { color: "#16a34a", fontSize: 13, fontWeight: "600", textAlign: "center", marginBottom: 4 },
  error: { color: RED_DEEP, fontSize: 13, fontWeight: "600", textAlign: "center" },
  button: {
    marginTop: 4,
    backgroundColor: RED,
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: "center",
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.55 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  link: { paddingVertical: 8, textAlign: "center", color: INK, fontSize: 13, fontWeight: "600" },
  installRow: { alignItems: "center", gap: 10 },
  installLabel: { fontSize: 13, fontWeight: "600", color: MUTED },
  logoButtons: { flexDirection: "row", alignItems: "center", gap: 14 },
  logoBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  guideCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
    padding: 16,
    gap: 12,
  },
  guideTitle: { fontSize: 14, fontWeight: "700", color: INK, textAlign: "center" },
  guideTabs: {
    flexDirection: "row",
    backgroundColor: "#f3f3f3",
    borderRadius: 999,
    padding: 3,
    gap: 4,
  },
  guideTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
  },
  guideTabActive: { backgroundColor: RED },
  guideTabText: { fontSize: 13, fontWeight: "600", color: MUTED },
  guideTabTextActive: { color: "#fff" },
  guideBody: { gap: 10 },
  installBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: RED,
    borderRadius: 999,
    paddingVertical: 12,
  },
  installBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  installHintDark: { fontSize: 12, color: RED_DEEP, textAlign: "center", fontWeight: "600" },
  guideSub: { fontSize: 12, color: MUTED, textAlign: "center" },
  stepCard: {
    backgroundColor: "#f8f8f8",
    borderRadius: 12,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
  },
  stepHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: RED,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBadgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  stepTitle: { flex: 1, fontSize: 12, fontWeight: "600", color: INK },
  mockBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockUrl: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#f1f3f4",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  mockUrlText: { fontSize: 11, color: MUTED },
  mockHighlightCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: RED,
    alignItems: "center",
    justifyContent: "center",
  },
  mockMenu: {
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 6,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockMenuRowActive: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "rgba(230,0,18,0.08)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  mockMenuTextActive: { flex: 1, fontSize: 12, fontWeight: "700", color: RED_DEEP },
  mockSafariBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockIosConfirm: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockMuted: { fontSize: 11, color: MUTED },
  mockBold: { fontSize: 12, fontWeight: "700", color: INK },
  mockPillRed: {
    backgroundColor: RED,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  mockPillRedText: { color: "#fff", fontSize: 11, fontWeight: "700" },
});
