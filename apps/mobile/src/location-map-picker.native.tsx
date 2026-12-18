import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import type { CameraRef, LngLat } from "@maplibre/maplibre-react-native";
import { CITY_MAP_ZOOM, DEFAULT_MAP_ZOOM, getCurrentCoords, QUITO_CENTER, type Coords } from "./geo";
import { isExpoGo, loadMapLibre, MapNativeMessage, NATIVE_MAP_STYLE } from "./maplibre-native";
import { radius, stitch, type as typography } from "./theme";

import type { LocationMapPickerProps } from "./location-map-picker-types";

const MAP_HEIGHT = 340;

type Props = LocationMapPickerProps;

export type { LocationMapPickerProps } from "./location-map-picker-types";
const quito: LngLat = [QUITO_CENTER.longitude, QUITO_CENTER.latitude];

export function LocationMapPicker(props: Props) {
  if (isExpoGo()) {
    return (
      <View style={styles.wrap}>
        <MapNativeMessage minHeight={MAP_HEIGHT} message="Abre el mapa de sede en el build de desarrollo de TecnoQuito." />
      </View>
    );
  }
  return <NativeLocationMapPicker {...props} />;
}

function NativeLocationMapPicker({
  initialLatitude,
  initialLongitude,
  locked,
  locateNonce = 0,
  onCenterChange,
}: Props) {
  const { Map, Camera } = loadMapLibre();
  const camera = useRef<CameraRef>(null);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const lastLocateNonce = useRef(0);
  const bootedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [locating, setLocating] = useState(true);

  const hasInitial =
    initialLatitude != null &&
    initialLongitude != null &&
    Number.isFinite(initialLatitude) &&
    Number.isFinite(initialLongitude);

  useEffect(() => {
    if (!ready || bootedRef.current) return;
    bootedRef.current = true;
    let cancelled = false;

    void (async () => {
      let start: Coords = hasInitial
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
      if (cancelled) return;
      camera.current?.easeTo({
        center: [start.longitude, start.latitude],
        zoom,
        duration: 0,
      });
      onCenterChangeRef.current(start);
      setLocating(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, hasInitial, initialLatitude, initialLongitude]);

  useEffect(() => {
    if (!locateNonce || locateNonce === lastLocateNonce.current || locked) return;
    lastLocateNonce.current = locateNonce;
    let cancelled = false;
    void (async () => {
      setLocating(true);
      try {
        const c = await getCurrentCoords();
        if (cancelled) return;
        camera.current?.easeTo({
          center: [c.longitude, c.latitude],
          zoom: DEFAULT_MAP_ZOOM,
          duration: 250,
        });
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

  function onRegionDidChange(event: { nativeEvent: { center: LngLat } }) {
    const [longitude, latitude] = event.nativeEvent.center;
    onCenterChangeRef.current({ latitude, longitude });
  }

  if (failed) {
    return (
      <View style={styles.wrap}>
        <MapNativeMessage minHeight={MAP_HEIGHT} message="No se pudo cargar el mapa. Revisa la conexión e inténtalo de nuevo." />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.mapShell}>
        <Map
          style={StyleSheet.absoluteFill}
          androidView="texture"
          mapStyle={NATIVE_MAP_STYLE}
          logo={false}
          dragPan={!locked}
          touchZoom={!locked}
          doubleTapZoom={!locked}
          doubleTapHoldZoom={!locked}
          touchRotate={!locked}
          touchPitch={!locked}
          onDidFinishLoadingStyle={() => setReady(true)}
          onDidFailLoadingMap={() => setFailed(true)}
          onRegionDidChange={onRegionDidChange}
        >
          <Camera ref={camera} initialViewState={{ center: quito, zoom: CITY_MAP_ZOOM }} maxZoom={19} />
        </Map>
        <View pointerEvents="none" style={styles.crosshair}>
          <View style={[styles.pin, locked && styles.pinLocked]} />
          <View style={styles.pinShadow} />
        </View>
        {locked ? (
          <View pointerEvents="none" style={styles.lockedBadge}>
            <Text style={styles.lockedBadgeText}>Seleccionada</Text>
          </View>
        ) : null}
        {(locating || !ready) ? (
          <View style={styles.loading}>
            <ActivityIndicator color={stitch.primaryContainer} />
          </View>
        ) : null}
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
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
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
  pinLocked: { backgroundColor: stitch.primaryContainer },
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
    zIndex: 3,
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
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.5)",
    zIndex: 4,
  },
  hint: { ...typography.bodyMd, color: stitch.onSurfaceVariant },
});