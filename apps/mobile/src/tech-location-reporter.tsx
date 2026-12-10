import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { reportTechnicianLocation } from "./api";
import { watchCoords, type GeoFix } from "./geo";
import { readToken } from "./session";

const MIN_SEND_MS = 15000;

/**
 * Mientras la PWA del técnico está abierta, reporta GPS a la oficina.
 * Al cerrar la app / pestaña el navegador deja de emitir ubicación.
 */
export function TechLocationReporter() {
  const lastSentAt = useRef(0);
  const lastFix = useRef<GeoFix | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (Platform.OS !== "web") return;

    let alive = true;

    async function push(fix: GeoFix, force = false) {
      const now = Date.now();
      if (!force && now - lastSentAt.current < MIN_SEND_MS) return;
      if (sending.current) return;
      sending.current = true;
      try {
        const token = await readToken();
        if (!token || !alive) return;
        await reportTechnicianLocation(token, {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy ?? null,
        });
        lastSentAt.current = Date.now();
      } catch {
        // Silencioso: fallos de GPS/red no deben romper la UI del técnico.
      } finally {
        sending.current = false;
      }
    }

    const stopWatch = watchCoords(
      (fix) => {
        lastFix.current = fix;
        void push(fix);
      },
      () => undefined,
    );

    const heartbeat = setInterval(() => {
      if (AppState.currentState !== "active") return;
      if (lastFix.current) void push(lastFix.current, true);
    }, MIN_SEND_MS);

    function onVisibility() {
      if (typeof document === "undefined") return;
      if (document.visibilityState === "visible" && lastFix.current) {
        void push(lastFix.current, true);
      }
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      alive = false;
      stopWatch();
      clearInterval(heartbeat);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, []);

  return null;
}
