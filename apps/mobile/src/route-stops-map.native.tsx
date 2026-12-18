import Constants, { ExecutionEnvironment } from "expo-constants";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { CameraRef, LngLat } from "@maplibre/maplibre-react-native";
import { CITY_MAP_ZOOM, QUITO_CENTER } from "./geo";
import { ROUTE_FOCUS_ZOOM, routeStopColors } from "./route-map-presentation";
import type { RouteStopsMapProps } from "./route-stops-map-types";
import { stitch, type } from "./theme";

type Props = RouteStopsMapProps;

export type { HomeBaseMarker, RouteStopMarker, RouteStopsMapProps } from "./route-stops-map-types";
const mapStyle = "https://tiles.openfreemap.org/styles/liberty";
const quito: LngLat = [QUITO_CENTER.longitude, QUITO_CENTER.latitude];

export function RouteStopsMap(props: Props) {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return <MapMessage style={props.style} message="Abre el mapa de Ruta en el build de desarrollo de TecnoQuito." />;
  }
  return <NativeRouteStopsMap {...props} />;
}

function NativeRouteStopsMap({ stops, homeBase, followFocus, focusStopId, onSelectStop, onLongSelectStop, style }: Props) {
  const { Map, Camera, Marker } = require("@maplibre/maplibre-react-native") as typeof import("@maplibre/maplibre-react-native");
  const camera = useRef<CameraRef>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const focus = followFocus ? stops.find((stop) => stop.id === focusStopId) : undefined;
    if (focus) {
      camera.current?.easeTo({ center: [focus.longitude, focus.latitude], zoom: ROUTE_FOCUS_ZOOM, duration: 250 });
      return;
    }
    const points = homeBase ? [...stops, homeBase] : stops;
    if (points.length < 2) {
      const [first] = points;
      camera.current?.easeTo({
        center: first ? [first.longitude, first.latitude] : quito,
        zoom: first ? ROUTE_FOCUS_ZOOM : CITY_MAP_ZOOM,
        duration: 250,
      });
      return;
    }
    const longs = points.map(({ longitude }) => longitude);
    const lats = points.map(({ latitude }) => latitude);
    const west = Math.min(...longs);
    const south = Math.min(...lats);
    const east = Math.max(...longs);
    const north = Math.max(...lats);
    if (west === east && south === north) {
      camera.current?.easeTo({ center: [west, south], zoom: ROUTE_FOCUS_ZOOM, duration: 250 });
    } else {
      camera.current?.fitBounds([west, south, east, north], {
        padding: { top: 48, right: 48, bottom: 48, left: 48 }, duration: 250,
      });
    }
  }, [ready, stops, homeBase, followFocus, focusStopId]);

  if (failed) return <MapMessage style={style} message="No se pudo cargar el mapa. Revisa la conexión y vuelve a abrir Ruta." />;

  return (
    <View style={[styles.shell, style]}>
      <Map style={StyleSheet.absoluteFill} androidView="texture" mapStyle={mapStyle} logo={false}
        onDidFinishLoadingStyle={() => setReady(true)} onDidFailLoadingMap={() => setFailed(true)}>
        <Camera ref={camera} initialViewState={{ center: quito, zoom: CITY_MAP_ZOOM }} maxZoom={19} />
        {homeBase ? (
          <Marker lngLat={[homeBase.longitude, homeBase.latitude]}>
            <View accessibilityLabel={homeBase.label} style={[styles.pin, styles.home]}>
              <Text style={styles.homeText}>Sede</Text>
            </View>
          </Marker>
        ) : null}
        {stops.map((stop) => {
          const focused = stop.id === focusStopId;
          const colors = routeStopColors(Boolean(stop.urgent), stop.color);
          return (
            <Marker key={stop.id} lngLat={[stop.longitude, stop.latitude]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Parada ${stop.stopNumber}`}
                onPress={onSelectStop ? () => onSelectStop(stop.id) : undefined}
                onLongPress={onLongSelectStop ? () => onLongSelectStop(stop.id) : undefined}
                style={[styles.pin, focused && styles.focused, { backgroundColor: colors.background }]}>
                <Text style={[styles.number, { color: colors.foreground }]}>{stop.stopNumber}</Text>
              </Pressable>
            </Marker>
          );
        })}
      </Map>
    </View>
  );
}

function MapMessage({ style, message }: { style: Props["style"]; message: string }) {
  return <View style={[styles.shell, styles.center, style]}><Text style={styles.hint}>{message}</Text></View>;
}

const styles = StyleSheet.create({
  shell: { width: "100%", overflow: "hidden", backgroundColor: stitch.surfaceContainer },
  center: { justifyContent: "center", alignItems: "center" },
  hint: { ...type.bodyMd, color: stitch.onSurfaceVariant, paddingHorizontal: 16, textAlign: "center" },
  pin: { minWidth: 28, height: 28, borderRadius: 16, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  focused: { minWidth: 34, height: 34, borderRadius: 18, borderColor: stitch.tertiaryContainer },
  number: { fontSize: 13, fontWeight: "700" },
  home: { backgroundColor: stitch.primary, paddingHorizontal: 7 },
  homeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
});
