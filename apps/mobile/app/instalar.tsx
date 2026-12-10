import { useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { Icon } from "../src/chrome";

const ANDROID_PRIMARY = "#1f8b4c";
const ANDROID_ACCENT = "#3DDC84";
const ANDROID_SOFT = "#eef9f2";
const ANDROID_BG = "#f5fbf7";

const APPLE_INK = "#111111";
const APPLE_BLUE = "#007AFF";
const APPLE_SOFT = "#e8f2ff";
const APPLE_BG = "#f5f5f7";

const MUTED = "#6b6b6b";

export default function InstallGuide() {
  const { os } = useLocalSearchParams<{ os?: string }>();
  const isIos = os === "ios";
  const [installHint, setInstallHint] = useState("");

  async function installAndroid() {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const w = window as unknown as {
      __tqInstallPrompt?: (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null;
    };
    const deferred = w.__tqInstallPrompt;
    if (deferred) {
      w.__tqInstallPrompt = null;
      try {
        await deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice.outcome === "accepted") {
          setInstallHint("¡Listo! La app se está instalando en tu celular.");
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

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      style={[styles.root, { backgroundColor: isIos ? APPLE_BG : ANDROID_BG }]}
    >
      <View style={styles.container}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }}
          style={styles.back}
          hitSlop={8}
        >
          <Icon name="arrow-back" size={22} color={isIos ? APPLE_INK : ANDROID_PRIMARY} />
          <Text style={[styles.backText, { color: isIos ? APPLE_INK : ANDROID_PRIMARY }]}>Volver</Text>
        </Pressable>

        <View style={styles.brandHeader}>
          <Image source={require("../assets/logo-tecnoquito.png")} style={styles.logo} resizeMode="contain" />
          <View
            style={[
              styles.osPill,
              isIos ? styles.osPillIos : styles.osPillAndroid,
            ]}
          >
            <MaterialCommunityIcons
              name={isIos ? "apple" : "android"}
              size={20}
              color={isIos ? "#fff" : "#fff"}
            />
            <Text style={styles.osPillText}>{isIos ? "Guía para iPhone (Apple)" : "Guía para Android"}</Text>
          </View>
        </View>

        {!isIos ? (
          <View style={styles.body}>
            <Pressable
              onPress={() => void installAndroid()}
              style={({ pressed }) => [styles.androidBtn, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Icon name="download" size={20} color="#fff" />
              <Text style={styles.androidBtnText}>Descargar app para Android</Text>
            </Pressable>
            {installHint ? <Text style={styles.androidHint}>{installHint}</Text> : null}

            <Text style={styles.sectionLabel}>Si no se abre automático, instálala en Chrome:</Text>

            <View style={[styles.stepCard, styles.stepCardAndroid]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: ANDROID_PRIMARY }]}>
                  <Text style={styles.stepBadgeText}>1</Text>
                </View>
                <Text style={styles.stepTitle}>Toca el menú ⋮ arriba a la derecha en Chrome</Text>
              </View>
              <View style={styles.mockBar}>
                <View style={styles.mockUrl}>
                  <Icon name="lock" size={12} color={MUTED} />
                  <Text style={styles.mockUrlText}>tecnoquito</Text>
                </View>
                <View style={[styles.mockHighlightCircle, { backgroundColor: ANDROID_PRIMARY }]}>
                  <Icon name="more-vert" size={16} color="#fff" />
                </View>
              </View>
            </View>

            <View style={[styles.stepCard, styles.stepCardAndroid]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: ANDROID_PRIMARY }]}>
                  <Text style={styles.stepBadgeText}>2</Text>
                </View>
                <Text style={styles.stepTitle}>Elige «Instalar aplicación» y confirma</Text>
              </View>
              <View style={styles.mockMenu}>
                <View style={[styles.mockMenuRowActive, { backgroundColor: ANDROID_SOFT }]}>
                  <Icon name="install-mobile" size={16} color={ANDROID_PRIMARY} />
                  <Text style={[styles.mockMenuTextActive, { color: ANDROID_PRIMARY }]}>
                    Instalar aplicación
                  </Text>
                </View>
              </View>
            </View>

            <Pressable onPress={() => router.replace("/instalar?os=ios" as "/")} style={styles.switchLink}>
              <MaterialCommunityIcons name="apple" size={16} color={MUTED} />
              <Text style={styles.switchText}>¿Usas iPhone? Ver guía de Apple</Text>
            </Pressable>
            <Pressable onPress={() => router.replace("/")} style={[styles.switchLink, styles.homeLinkTight]}>
              <Image source={require("../assets/favicon-emblem.png")} style={styles.miniLogo} resizeMode="contain" />
              <Text style={styles.switchText}>Volver a Inicio</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.body}>
            <View style={[styles.stepCard, styles.stepCardIos]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: APPLE_INK }]}>
                  <Text style={styles.stepBadgeText}>1</Text>
                </View>
                <Text style={styles.stepTitle}>
                  Abre TecnoQuito en Safari y ve a la pantalla de inicio de sesión
                </Text>
                <MaterialCommunityIcons name="apple-safari" size={22} color={APPLE_BLUE} />
              </View>
            </View>

            <View style={[styles.stepCard, styles.stepCardIos]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: APPLE_INK }]}>
                  <Text style={styles.stepBadgeText}>2</Text>
                </View>
                <Text style={styles.stepTitle}>Toca el botón Compartir</Text>
              </View>
              <View style={styles.mockSafariBar}>
                <Icon name="chevron-left" size={16} color={MUTED} />
                <Icon name="chevron-right" size={16} color={MUTED} />
                <View style={[styles.mockHighlightCircle, { backgroundColor: APPLE_BLUE }]}>
                  <Icon name="ios-share" size={15} color="#fff" />
                </View>
                <Icon name="menu-book" size={15} color={MUTED} />
                <Icon name="filter-none" size={14} color={MUTED} />
              </View>
            </View>

            <View style={[styles.stepCard, styles.stepCardIos]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: APPLE_INK }]}>
                  <Text style={styles.stepBadgeText}>3</Text>
                </View>
                <Text style={styles.stepTitle}>Desliza y toca «Agregar a inicio»</Text>
              </View>
              <View style={styles.mockMenu}>
                <View style={[styles.mockMenuRowActive, { backgroundColor: APPLE_SOFT }]}>
                  <Text style={[styles.mockMenuTextActive, { color: APPLE_BLUE }]}>Agregar a inicio</Text>
                  <Icon name="add-box" size={16} color={APPLE_BLUE} />
                </View>
              </View>
            </View>

            <View style={[styles.stepCard, styles.stepCardIos]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: APPLE_INK }]}>
                  <Text style={styles.stepBadgeText}>4</Text>
                </View>
                <Text style={styles.stepTitle}>Pulsa «Agregar» arriba a la derecha</Text>
              </View>
              <View style={styles.mockIosConfirm}>
                <Text style={styles.mockMuted}>Cancelar</Text>
                <Text style={styles.mockBold}>TecnoQuito</Text>
                <View style={[styles.mockPill, { backgroundColor: APPLE_BLUE }]}>
                  <Text style={styles.mockPillText}>Agregar</Text>
                </View>
              </View>
            </View>

            <Pressable onPress={() => router.replace("/instalar?os=android" as "/")} style={styles.switchLink}>
              <MaterialCommunityIcons name="android" size={16} color={ANDROID_PRIMARY} />
              <Text style={styles.switchText}>¿Usas Android? Ver guía de Android</Text>
            </Pressable>
            <Pressable onPress={() => router.replace("/")} style={[styles.switchLink, styles.homeLinkTight]}>
              <Image source={require("../assets/favicon-emblem.png")} style={styles.miniLogo} resizeMode="contain" />
              <Text style={styles.switchText}>Volver a Inicio</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1, padding: 24, alignItems: "center" },
  container: { width: "100%", maxWidth: 420, gap: 16 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 },
  backText: { fontSize: 14, fontWeight: "700" },
  brandHeader: { alignItems: "center", gap: 12 },
  logo: { width: "100%", maxWidth: 280, height: 68 },
  osPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  osPillAndroid: { backgroundColor: ANDROID_PRIMARY },
  osPillIos: { backgroundColor: APPLE_INK },
  osPillText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  body: { gap: 12 },
  androidBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: ANDROID_PRIMARY,
    borderRadius: 999,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: ANDROID_ACCENT,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  androidBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  androidHint: { fontSize: 12, color: ANDROID_PRIMARY, textAlign: "center", fontWeight: "600" },
  sectionLabel: { fontSize: 12, color: MUTED, textAlign: "center", marginTop: 4 },
  stepCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 14,
    gap: 10,
    borderWidth: 1,
  },
  stepCardAndroid: { borderColor: "rgba(31,139,76,0.2)" },
  stepCardIos: { borderColor: "rgba(17,17,17,0.12)" },
  stepHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBadgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  stepTitle: { flex: 1, fontSize: 13, fontWeight: "600", color: APPLE_INK },
  mockBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8f8f8",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockUrl: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  mockUrlText: { fontSize: 11, color: MUTED },
  mockHighlightCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  mockMenu: {
    backgroundColor: "#f8f8f8",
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
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  mockMenuTextActive: { flex: 1, fontSize: 13, fontWeight: "700" },
  mockSafariBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#f8f8f8",
    borderRadius: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockIosConfirm: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8f8f8",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  mockMuted: { fontSize: 12, color: MUTED },
  mockBold: { fontSize: 13, fontWeight: "700", color: APPLE_INK },
  mockPill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  mockPillText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  miniLogo: { width: 24, height: 16 },
  homeLinkTight: { marginTop: -16 },
  switchLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  switchText: { fontSize: 12, fontWeight: "600", color: MUTED },
});
