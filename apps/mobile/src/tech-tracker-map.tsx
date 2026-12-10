import { createElement, useEffect, useRef, useState } from "react";
import { Platform, Text, View, StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CITY_MAP_ZOOM, DEFAULT_MAP_ZOOM, QUITO_CENTER } from "./geo";
import { stitch, type as typography } from "./theme";

export type TechPersonMarker = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  color: string;
  stale?: boolean;
};

export type TechStopMarker = {
  id: string;
  stopNumber: number;
  title: string;
  latitude: number;
  longitude: number;
  color: string;
};

type Props = {
  people: TechPersonMarker[];
  stops?: TechStopMarker[];
  focusId?: string | null;
  style?: StyleProp<ViewStyle>;
};

function personIcon(label: string, color: string, focused: boolean, stale: boolean) {
  const size = focused ? 40 : 34;
  const opacity = stale ? 0.55 : 1;
  const safe = label.replace(/[<>&"']/g, "").slice(0, 3);
  return L.divIcon({
    className: "tq-tech-marker",
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:${size / 2}px;
      background:${color};color:#fff;font:700 ${focused ? 13 : 12}px/${size}px system-ui,sans-serif;
      text-align:center;border:2px solid #fff;opacity:${opacity};
      box-shadow:0 1px 4px rgba(0,0,0,.35);
      ${focused ? "outline:3px solid rgba(0,110,231,.45);" : ""}
      ${stale ? "filter:grayscale(0.35);" : ""}
    ">${safe}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function stopIcon(stopNumber: number, color: string) {
  const size = 28;
  return L.divIcon({
    className: "tq-route-stop-marker",
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:${size / 2}px;
      background:${color};color:#fff;font:700 12px/${size}px system-ui,sans-serif;
      text-align:center;border:2px solid #fff;opacity:0.92;
      box-shadow:0 1px 4px rgba(0,0,0,.3);
    ">${stopNumber}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function fitAll(map: L.Map, people: TechPersonMarker[], stops: TechStopMarker[]) {
  const points: L.LatLngExpression[] = [
    ...people.map((p) => [p.latitude, p.longitude] as L.LatLngExpression),
    ...stops.map((s) => [s.latitude, s.longitude] as L.LatLngExpression),
  ];
  if (points.length === 1) {
    map.setView(points[0]!, Math.min(DEFAULT_MAP_ZOOM, 14));
    return;
  }
  if (points.length > 1) {
    map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 14 });
    return;
  }
  map.setView([QUITO_CENTER.latitude, QUITO_CENTER.longitude], CITY_MAP_ZOOM);
}

function geometryKey(people: TechPersonMarker[], stops: TechStopMarker[]) {
  const peoplePart = people.map((p) => `${p.id}:${p.latitude.toFixed(5)}:${p.longitude.toFixed(5)}:${p.stale ? 1 : 0}`).join("|");
  const stopPart = stops.map((s) => `${s.id}:${s.latitude.toFixed(5)}:${s.longitude.toFixed(5)}:${s.stopNumber}`).join("|");
  return `${peoplePart}#${stopPart}`;
}

/**
 * Mapa Leaflet: técnicos en vivo + paradas en ruta.
 */
export function TechTrackerMap({ people, stops = [], focusId = null, style }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [mapReady, setMapReady] = useState(false);
  const lastGeometryRef = useRef("");

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }

  useEffect(() => {
    if (Platform.OS !== "web" || size.height < 40 || mapRef.current || !containerRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
    }).setView([QUITO_CENTER.latitude, QUITO_CENTER.longitude], CITY_MAP_ZOOM);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setMapReady(true);
    requestAnimationFrame(() => map.invalidateSize());
    window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      setMapReady(false);
    };
  }, [size.height >= 40]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || size.height < 40) return;
    map.invalidateSize();
  }, [size]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!mapReady || !map || !layer) return;

    layer.clearLayers();

    for (const stop of stops) {
      L.marker([stop.latitude, stop.longitude], {
        icon: stopIcon(stop.stopNumber, stop.color),
        title: stop.title,
        zIndexOffset: 100,
      }).addTo(layer);
    }

    for (const person of people) {
      const focused = Boolean(focusId && person.id === focusId);
      L.marker([person.latitude, person.longitude], {
        icon: personIcon(person.label, person.color, focused, Boolean(person.stale)),
        title: person.label,
        zIndexOffset: focused ? 1000 : 400,
      }).addTo(layer);
    }
  }, [people, stops, focusId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    map.invalidateSize();

    if (focusId) {
      const focusedPerson = people.find((person) => person.id === focusId);
      // Parent already filtered stops to the selected technician.
      if (focusedPerson || stops.length > 0) {
        fitAll(map, focusedPerson ? [focusedPerson] : [], stops);
        return;
      }
    }

    const key = geometryKey(people, stops);
    if (key === lastGeometryRef.current) return;
    lastGeometryRef.current = key;
    fitAll(map, people, stops);
  }, [people, stops, focusId, mapReady]);

  if (Platform.OS !== "web") {
    return (
      <View style={[styles.mapShell, style]} onLayout={onLayout}>
        <Text style={styles.hint}>El rastreador está disponible en la versión web.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.mapShell, style]} onLayout={onLayout}>
      {createElement("div", {
        ref: containerRef,
        style: {
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          width: "100%",
          height: "100%",
          zIndex: 0,
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  mapShell: {
    width: "100%",
    overflow: "hidden",
    position: "relative",
    backgroundColor: stitch.surfaceContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  hint: {
    ...typography.bodyMd,
    color: stitch.onSurfaceVariant,
    paddingHorizontal: 16,
    textAlign: "center",
  },
});
