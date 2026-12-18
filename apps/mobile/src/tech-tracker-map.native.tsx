import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { CameraRef, LngLat } from "@maplibre/maplibre-react-native";
import { CITY_MAP_ZOOM, DEFAULT_MAP_ZOOM, QUITO_CENTER } from "./geo";
import { isExpoGo, loadMapLibre, MapNativeMessage, NATIVE_MAP_STYLE } from "./maplibre-native";
import type { TechTrackerMapProps } from "./tech-tracker-map-types";

type Props = TechTrackerMapProps;

export type { TechPersonMarker, TechStopMarker, TechTrackerMapProps } from "./tech-tracker-map-types";
const quito: LngLat = [QUITO_CENTER.longitude, QUITO_CENTER.latitude];

function geometryKey(
  people: Props["people"],
  stops: NonNullable<Props["stops"]>,
): string {
  const peoplePart = people
    .map((p) => `${p.id}:${p.latitude.toFixed(5)}:${p.longitude.toFixed(5)}:${p.stale ? 1 : 0}`)
    .join("|");
  const stopPart = stops
    .map((s) => `${s.id}:${s.latitude.toFixed(5)}:${s.longitude.toFixed(5)}:${s.stopNumber}`)
    .join("|");
  return `${peoplePart}#${stopPart}`;
}

export function TechTrackerMap({ people, stops = [], focusId = null, style }: Props) {
  if (isExpoGo()) {
    return (
      <MapNativeMessage
        style={style}
        minHeight={200}
        message="Abre el rastreador en el build de desarrollo de TecnoQuito."
      />
    );
  }
  return <NativeTechTrackerMap people={people} stops={stops} focusId={focusId} style={style} />;
}

function NativeTechTrackerMap({ people, stops, focusId, style }: Props) {
  const { Map, Camera, Marker } = loadMapLibre();
  const camera = useRef<CameraRef>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastGeometryRef = useRef("");

  useEffect(() => {
    if (!ready) return;
    const map = camera.current;
    if (!map) return;

    const focusedPerson = focusId ? people.find((person) => person.id === focusId) : undefined;
    const fitPeople = focusedPerson ? [focusedPerson] : people;
    const fitStops = focusId && (focusedPerson || stops.length > 0) ? stops : focusId ? [] : stops;

    if (focusId && (focusedPerson || fitStops.length > 0)) {
      fitCamera(map, fitPeople, fitStops);
      return;
    }

    const key = geometryKey(people, stops);
    if (key === lastGeometryRef.current) return;
    lastGeometryRef.current = key;
    fitCamera(map, people, stops);
  }, [ready, people, stops, focusId]);

  if (failed) {
    return (
      <MapNativeMessage
        style={style}
        minHeight={200}
        message="No se pudo cargar el mapa. Revisa la conexión y vuelve a abrir el rastreador."
      />
    );
  }

  return (
    <View style={[styles.shell, style]}>
      <Map
        style={StyleSheet.absoluteFill}
        androidView="texture"
        mapStyle={NATIVE_MAP_STYLE}
        logo={false}
        onDidFinishLoadingStyle={() => setReady(true)}
        onDidFailLoadingMap={() => setFailed(true)}
      >
        <Camera ref={camera} initialViewState={{ center: quito, zoom: CITY_MAP_ZOOM }} maxZoom={19} />
        {stops.map((stop) => (
          <Marker key={`stop-${stop.id}`} lngLat={[stop.longitude, stop.latitude]}>
            <View accessibilityLabel={stop.title} style={[styles.stopPin, { backgroundColor: stop.color }]}>
              <Text style={styles.stopNumber}>{stop.stopNumber}</Text>
            </View>
          </Marker>
        ))}
        {people.map((person) => {
          const focused = Boolean(focusId && person.id === focusId);
          const size = focused ? 40 : 34;
          return (
            <Marker key={`person-${person.id}`} lngLat={[person.longitude, person.latitude]}>
              <View
                accessibilityLabel={person.label}
                style={[
                  styles.personPin,
                  {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    backgroundColor: person.color,
                    opacity: person.stale ? 0.55 : 1,
                    borderColor: focused ? "rgba(0,110,231,.85)" : "#fff",
                    borderWidth: focused ? 3 : 2,
                  },
                ]}
              >
                <Text style={[styles.personLabel, { fontSize: focused ? 13 : 12 }]}>
                  {person.label.replace(/[<>&"']/g, "").slice(0, 3)}
                </Text>
              </View>
            </Marker>
          );
        })}
      </Map>
    </View>
  );
}

function fitCamera(
  camera: CameraRef,
  people: Props["people"],
  stops: NonNullable<Props["stops"]>,
) {
  const points = [
    ...people.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
    ...stops.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
  ];
  if (points.length === 1) {
    const p = points[0]!;
    camera.easeTo({
      center: [p.longitude, p.latitude],
      zoom: Math.min(DEFAULT_MAP_ZOOM, 14),
      duration: 250,
    });
    return;
  }
  if (points.length > 1) {
    const longs = points.map((p) => p.longitude);
    const lats = points.map((p) => p.latitude);
    camera.fitBounds(
      [Math.min(...longs), Math.min(...lats), Math.max(...longs), Math.max(...lats)],
      { padding: { top: 48, right: 48, bottom: 48, left: 48 }, duration: 250 },
    );
    return;
  }
  camera.easeTo({ center: quito, zoom: CITY_MAP_ZOOM, duration: 250 });
}

const styles = StyleSheet.create({
  shell: { width: "100%", minHeight: 200, overflow: "hidden", backgroundColor: "#e8e8e8" },
  stopPin: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.92,
  },
  stopNumber: { color: "#fff", fontSize: 12, fontWeight: "700" },
  personPin: { alignItems: "center", justifyContent: "center" },
  personLabel: { color: "#fff", fontWeight: "700", textAlign: "center" },
});