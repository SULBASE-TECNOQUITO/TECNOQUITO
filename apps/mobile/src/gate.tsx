import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { homeFor, isAuthError, loadMe, loadSession, postAuthRoute } from "./api";
import { BrandBoot, hasBrandBootShown } from "./brand-boot";
import { clearToken, currentProfile, readToken, rememberProfile } from "./session";
import { stitch } from "./theme";

const MIN_BOOT_MS = 700;

export function RoleGate({ allow, children }: { allow: string | string[]; children: ReactNode }) {
  const allowed = Array.isArray(allow) ? allow : [allow];
  const allowsClient = allowed.includes("client");
  const currentRole = currentProfile()?.role;
  // Para clientes, esperamos a loadMe antes de mostrar /client para evitar parpadeo si falta completar perfil.
  const cachedMatch = !allowsClient && Boolean(currentRole && allowed.includes(currentRole));
  const [sessionReady, setSessionReady] = useState(cachedMatch);
  const [showBoot, setShowBoot] = useState(!cachedMatch);
  const bootOpacity = useRef(new Animated.Value(1)).current;
  const startedAt = useRef(Date.now());
  const allowKey = allowed.join(",");

  useEffect(() => {
    const allowedRoles = allowKey.split(",");
    void (async () => {
      const token = await readToken();
      if (!token) {
        router.replace("/");
        return;
      }
      try {
        const session = await loadSession(token);
        rememberProfile(session);
        if (!allowedRoles.includes(session.role)) {
          router.replace(homeFor(session.role) as "/");
          return;
        }
        if (allowedRoles.includes("client")) {
          const me = await loadMe(token).catch(() => null);
          const next = postAuthRoute(me, session.role);
          if (next !== "/client") {
            router.replace(next as "/");
            return;
          }
        }
        setSessionReady(true);
      } catch (err) {
        // Sin red o error del servidor: se conserva la sesión; solo se borra si ya no es válida.
        if (isAuthError(err)) await clearToken();
        router.replace("/");
      }
    })();
  }, [allowKey]);

  const usesSurfaceBoot =
    allowed.includes("client") || allowed.includes("supervisor") || allowed.includes("admin");

  useEffect(() => {
    if (!sessionReady) return;
    // Cliente / oficina: SurfaceBoot (ClientBootProvider) es el único BrandBoot.
    if (usesSurfaceBoot) {
      setShowBoot(false);
      return;
    }
    const elapsed = Date.now() - startedAt.current;
    const minWait = hasBrandBootShown() ? 0 : MIN_BOOT_MS;
    const wait = Math.max(0, minWait - elapsed);
    const timer = setTimeout(() => {
      Animated.timing(bootOpacity, {
        toValue: 0,
        duration: 280,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setShowBoot(false);
      });
    }, wait);
    return () => clearTimeout(timer);
  }, [sessionReady, bootOpacity, usesSurfaceBoot]);

  // Fondo neutro mientras valida sesión; el emblema lo pone ClientBootProvider.
  if (usesSurfaceBoot) {
    if (!sessionReady) return <View style={styles.root} />;
    return <>{children}</>;
  }

  if (!showBoot) return <>{children}</>;

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.bootLayer, { opacity: bootOpacity }]} pointerEvents="auto">
        <BrandBoot />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  bootLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    backgroundColor: stitch.background,
  },
});
