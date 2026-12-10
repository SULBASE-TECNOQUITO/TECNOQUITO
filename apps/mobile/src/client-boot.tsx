import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { BrandBoot, hasBrandBootShown } from "./brand-boot";
import { stitch } from "./theme";

const MIN_BOOT_MS = 700;
const MAX_BOOT_MS = 4500;

type ClientBootApi = {
  markHomeReady: () => void;
  /** true hasta que el inicio tiene datos (tab bar oculta). */
  booting: boolean;
};

const ClientBootContext = createContext<ClientBootApi>({
  markHomeReady: () => {},
  booting: true,
});

export function useClientBoot(): ClientBootApi {
  return useContext(ClientBootContext);
}

/** Cubre cliente u oficina hasta datos o timeout; un solo BrandBoot (primera carga). */
export function ClientBootProvider({ children }: { children: ReactNode }) {
  const [homeReady, setHomeReady] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const marked = useRef(false);
  const startedAt = useRef(Date.now());
  const alreadyAnimated = useRef(hasBrandBootShown()).current;

  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markHomeReady = useCallback(() => {
    if (marked.current) return;
    marked.current = true;
    const elapsed = Date.now() - startedAt.current;
    const minWait = alreadyAnimated ? 0 : MIN_BOOT_MS;
    const wait = Math.max(0, minWait - elapsed);
    if (readyTimer.current) clearTimeout(readyTimer.current);
    if (wait === 0) {
      setHomeReady(true);
      return;
    }
    readyTimer.current = setTimeout(() => setHomeReady(true), wait);
  }, []);

  // Seguridad: si el home no monta (deep link) o la API se cuelga, no dejar el logo eterno.
  useEffect(() => {
    const timer = setTimeout(() => {
      markHomeReady();
    }, MAX_BOOT_MS);
    return () => {
      clearTimeout(timer);
      if (readyTimer.current) clearTimeout(readyTimer.current);
    };
  }, [markHomeReady]);

  useEffect(() => {
    if (!homeReady || !showOverlay) return;
    Animated.timing(overlayOpacity, {
      toValue: 0,
      duration: 320,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setShowOverlay(false);
    });
  }, [homeReady, showOverlay, overlayOpacity]);

  const value = useMemo(
    () => ({ markHomeReady, booting: !homeReady }),
    [markHomeReady, homeReady],
  );

  return (
    <ClientBootContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {showOverlay ? (
          <Animated.View style={[styles.fade, { opacity: overlayOpacity }]} pointerEvents="auto">
            <BrandBoot />
          </Animated.View>
        ) : null}
      </View>
    </ClientBootContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stitch.background },
  fade: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 99999,
    backgroundColor: stitch.background,
  },
});
