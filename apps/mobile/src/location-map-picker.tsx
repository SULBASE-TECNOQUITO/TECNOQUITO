import { createElement, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Text, View, StyleSheet, Platform } from "react-native";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CITY_MAP_ZOOM, DEFAULT_MAP_ZOOM, getCurrentCoords, QUITO_CENTER, type Coords } from "./geo";
import { radius, stitch, type as typography } from "./theme";

import type { LocationMapPickerProps } from "./location-map-picker-types";

const MAP_HEIGHT = 340;

export type { LocationMapPickerProps } from "./location-map-picker-types";

type Props = LocationMapPickerProps;

/**
 * Mapa Leaflet (PWA / web): el centro es el punto elegido.
 * El marcador fijo en el centro actúa como el “muñeco”.
 */
export function LocationMapPicker({
  initialLatitude,
  initialLongitude,
  locked,
  locateNonce = 0,
  onCenterChange,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const lastLocateNonce = useRef(0);
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(true);

  const hasInitial =
    initialLatitude != null &&
    initialLongitude != null &&
    Number.isFinite(initialLatitude) &&
    Number.isFinite(initialLongitude);

  useEffect(() => {
    if (Platform.OS !== "web" || !containerRef.current || mapRef.current) return;

    let cancelled = false;
    const el = containerRef.current;

    async function boot() {
      let start = hasInitial
        ? { latitude: initialLatitude!, longitude: initialLongitude! }
        : QUITO_CENTER;
      let zoom = hasInitial ? DEFAULT_MAP_ZOOM : CITY_MAP_ZOOM;

      if (!hasInitial) {
        try {
          start = await getCurrentCoords();
          zoom = DEFAULT_MAP_ZOOM;
        } catch {
          // Quito
        }
      }
      if (cancelled || !el) return;

      const map = L.map(el, {
        zoomControl: true,
        attributionControl: true,
      }).setView([start.latitude, start.longitude], zoom);

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      mapRef.current = map;
      setLocating(false);
      setReady(true);
      onCenterChangeRef.current({ latitude: start.latitude, longitude: start.longitude });

      map.on("moveend", () => {
        const c = map.getCenter();
        onCenterChangeRef.current({ latitude: c.lat, longitude: c.lng });
      });

      requestAnimationFrame(() => map.invalidateSize());
      setTimeout(() => map.invalidateSize(), 200);
    }

    void boot();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (locked) {
      map.dragging.disable();
      map.scrollWheelZoom.disable();
      map.doubleClickZoom.disable();
      map.boxZoom.disable();
      map.keyboard.disable();
      map.touchZoom.disable();
      if (map.zoomControl) map.zoomControl.remove();
    } else {
      map.dragging.enable();
      map.scrollWheelZoom.enable();
      map.doubleClickZoom.enable();
      map.boxZoom.enable();
      map.keyboard.enable();
      map.touchZoom.enable();
      if (!map.zoomControl) L.control.zoom({ position: "topleft" }).addTo(map);
    }
  }, [locked]);

  useEffect(() => {
    if (!locateNonce || locateNonce === lastLocateNonce.current || locked) return;
    lastLocateNonce.current = locateNonce;
    let cancelled = false;
    (async () => {
      setLocating(true);
      try {
        const c = await getCurrentCoords();
        if (cancelled) return;
        const map = mapRef.current;
        if (map) map.setView([c.latitude, c.longitude], DEFAULT_MAP_ZOOM);
        onCenterChangeRef.current(c);
      } catch (e) {
        if (!cancelled) {
          Alert.alert("GPS", e instanceof Error ? e.message : "No se pudo obtener tu ubicación");
        }
      } finally {
        if (!cancelled) setLocating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locateNonce, locked]);

  if (Platform.OS !== "web") {
    return (
      <View style={styles.mapShell}>
        <Text style={styles.hint}>El mapa de pin está disponible en la versión web.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.mapShell}>
        {createElement("div", {
          ref: containerRef,
          style: {
            width: "100%",
            height: MAP_HEIGHT,
            minHeight: MAP_HEIGHT,
            zIndex: 0,
          },
        })}
        <View pointerEvents="none" style={styles.crosshair}>
          <View style={[styles.pin, locked && styles.pinLocked]} />
          <View style={styles.pinShadow} />
        </View>
        {locked ? (
          <View pointerEvents="none" style={styles.lockedBadge}>
            <Text style={styles.lockedBadgeText}>Seleccionada</Text>
          </View>
        ) : null}
        {(locating || !ready) && (
          <View style={styles.loading}>
            <ActivityIndicator color={stitch.primaryContainer} />
          </View>
        )}
      </View>
      {!locked ? (
        <Text style={styles.hint}>Mueve el mapa hasta el punto exacto. El marcador queda en el centro.</Text>
      ) : (
        <Text style={styles.hint}>Ubicación fijada. El técnico podrá llegar con Google Maps.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  mapShell: {
    height: MAP_HEIGHT,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: stitch.outlineVariant,
    position: "relative",
    backgroundColor: stitch.surfaceContainer,
  },
  crosshair: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 500,
  },
  pin: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: stitch.primary,
    borderWidth: 3,
    borderColor: "#fff",
    marginBottom: 18,
  },
  pinLocked: {
    backgroundColor: stitch.primaryContainer,
  },
  pinShadow: {
    position: "absolute",
    width: 10,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(0,0,0,0.25)",
    top: "50%",
    marginTop: 8,
  },
  lockedBadge: {
    position: "absolute",
    top: 10,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 550,
  },
  lockedBadgeText: {
    ...typography.labelMd,
    backgroundColor: "rgba(255,255,255,0.92)",
    color: stitch.primary,
    fontWeight: "700",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  loading: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.5)",
    zIndex: 600,
  },
  hint: { ...typography.bodyMd, color: stitch.onSurfaceVariant },
});
