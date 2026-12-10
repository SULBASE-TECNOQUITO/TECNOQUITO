import { createElement, useEffect, useRef, useState } from "react";
import { Platform, Text, View, StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CITY_MAP_ZOOM, DEFAULT_MAP_ZOOM, QUITO_CENTER } from "./geo";
import { stitch, type as typography } from "./theme";

export type RouteStopMarker = {
  id: string;
  stopNumber: number;
  latitude: number;
  longitude: number;
  urgent?: boolean;
  /** Color del pin (p. ej. técnico asignado). Si no hay, usa urgente/azul. */
  color?: string;
};

export type HomeBaseMarker = {
  label: string;
  latitude: number;
  longitude: number;
};

type Props = {
  stops: RouteStopMarker[];
  homeBase?: HomeBaseMarker | null;
  /** Cuando true, el mapa hace zoom a focusStopId. Si false, vista general. */
  followFocus?: boolean;
  focusStopId?: string | null;
  onSelectStop?: (id: string) => void;
  /** Mantener presionado un pin (móvil / clic derecho). */
  onLongSelectStop?: (id: string) => void;
  style?: StyleProp<ViewStyle>;
};

/** Zoom al enfocar una parada: amplio (menos preciso) para no “pegarse” a la calle. */
const FOCUS_ZOOM = 11;

function focusOn(map: L.Map, latitude: number, longitude: number) {
  const target: L.LatLngExpression = [latitude, longitude];
  map.stop();
  map.invalidateSize(false);
  map.setView(target, FOCUS_ZOOM, { animate: false });
  window.setTimeout(() => {
    if (!mapRefAlive(map)) return;
    map.invalidateSize(false);
    map.setView(target, FOCUS_ZOOM, { animate: false });
  }, 280);
}

function geometryKey(stops: RouteStopMarker[], homeBase?: HomeBaseMarker | null) {
  const stopPart = stops.map((s) => `${s.id}:${s.latitude}:${s.longitude}`).join("|");
  const homePart = homeBase ? `${homeBase.latitude}:${homeBase.longitude}` : "";
  return `${stopPart}#${homePart}`;
}

function mapRefAlive(map: L.Map) {
  const container = map.getContainer();
  return Boolean(container?.isConnected);
}

const UNASSIGNED_PIN = "#C4C4C4";
const UNASSIGNED_PIN_TEXT = "#5a5a5a";
/** Prioritario: grisáceo-rojo tenue (nunca color de técnico). */
const URGENT_PIN = "#C9A3A3";
const URGENT_PIN_TEXT = "#5c3a3a";

function numberedIcon(stopNumber: number, urgent: boolean, focused: boolean, color?: string) {
  const assigned = Boolean(color);
  // Prioritario sin asignar → grisáceo-rojo. Al asignar técnico se quita y usa su color.
  const showUrgentWash = urgent && !assigned;
  const bg = assigned ? color! : showUrgentWash ? URGENT_PIN : UNASSIGNED_PIN;
  const fg = assigned ? "#fff" : showUrgentWash ? URGENT_PIN_TEXT : UNASSIGNED_PIN_TEXT;
  const size = focused ? 34 : 28;
  return L.divIcon({
    className: "tq-stop-marker",
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:${size / 2}px;
      background:${bg};color:${fg};font:700 ${focused ? 15 : 13}px/${size}px system-ui,sans-serif;
      text-align:center;border:2px solid #fff;
      box-shadow:0 1px 4px rgba(0,0,0,.${assigned || showUrgentWash ? "28" : "18"});
      opacity:${assigned || showUrgentWash ? "1" : "0.85"};
      ${focused ? "outline:3px solid rgba(0,110,231,.45);" : ""}
    ">${stopNumber}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function houseIcon() {
  return L.divIcon({
    className: "tq-home-marker",
    html: `<div style="
      width:36px;height:36px;border-radius:18px;
      background:${stitch.primaryContainer};border:2px solid #fff;
      box-shadow:0 2px 6px rgba(0,0,0,.35);
      display:flex;align-items:center;justify-content:center;
    " title="TecnoQuito">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
        <path d="M12 3.2 3.5 10.2V21h6.2v-6.2h4.6V21h6.2V10.2L12 3.2z"/>
      </svg>
    </div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function showOverview(map: L.Map, stops: RouteStopMarker[], homeBase?: HomeBaseMarker | null) {
  const points: L.LatLngExpression[] = stops.map((s) => [s.latitude, s.longitude]);
  if (homeBase) points.push([homeBase.latitude, homeBase.longitude]);

  if (points.length === 1) {
    map.setView(points[0]!, Math.min(DEFAULT_MAP_ZOOM, FOCUS_ZOOM));
    return;
  }
  if (points.length > 1) {
    map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 11 });
    return;
  }
  map.setView([QUITO_CENTER.latitude, QUITO_CENTER.longitude], CITY_MAP_ZOOM);
}

/**
 * Mapa Leaflet con marcadores numerados + sede TecnoQuito (casita).
 */
export function RouteStopsMap({
  stops,
  homeBase = null,
  followFocus = false,
  focusStopId,
  onSelectStop,
  onLongSelectStop,
  style,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectStop);
  const onLongSelectRef = useRef(onLongSelectStop);
  onSelectRef.current = onSelectStop;
  onLongSelectRef.current = onLongSelectStop;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [mapReady, setMapReady] = useState(false);
  const lastGeometryRef = useRef<string>("");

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

    if (homeBase) {
      L.marker([homeBase.latitude, homeBase.longitude], {
        icon: houseIcon(),
        title: homeBase.label,
        zIndexOffset: 500,
      }).addTo(layer);
    }

    for (const stop of stops) {
      const focused = Boolean(focusStopId && stop.id === focusStopId);
      const marker = L.marker([stop.latitude, stop.longitude], {
        icon: numberedIcon(stop.stopNumber, Boolean(stop.urgent), focused, stop.color),
        title: `Parada ${stop.stopNumber}`,
        zIndexOffset: focused ? 1000 : 0,
      });
      let longTimer: ReturnType<typeof setTimeout> | null = null;
      let longFired = false;
      const clearLong = () => {
        if (longTimer) clearTimeout(longTimer);
        longTimer = null;
      };
      const startLong = () => {
        longFired = false;
        clearLong();
        longTimer = setTimeout(() => {
          longFired = true;
          onLongSelectRef.current?.(stop.id);
        }, 450);
      };
      marker.on("click", (event) => {
        if (longFired) {
          L.DomEvent.stop(event);
          longFired = false;
          return;
        }
        onSelectRef.current?.(stop.id);
      });
      marker.on("contextmenu", (event) => {
        L.DomEvent.preventDefault(event);
        onLongSelectRef.current?.(stop.id);
      });
      marker.on("mousedown", startLong);
      marker.on("touchstart", startLong);
      marker.on("mouseup", clearLong);
      marker.on("mouseout", clearLong);
      marker.on("touchend", clearLong);
      marker.on("touchmove", clearLong);
      marker.addTo(layer);
    }
  }, [stops, homeBase, focusStopId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    map.invalidateSize();

    if (followFocus) {
      const focused = stops.find((stop) => stop.id === focusStopId);
      if (focused) {
        focusOn(map, focused.latitude, focused.longitude);
        return;
      }
    }

    // Vista fija: solo reacomoda cuando cambian coordenadas reales, no al cambiar foco/color.
    const key = geometryKey(stops, homeBase);
    if (key === lastGeometryRef.current) return;
    lastGeometryRef.current = key;
    map.stop();
    showOverview(map, stops, homeBase);
  }, [followFocus, focusStopId, stops, homeBase, mapReady]);

  if (Platform.OS !== "web") {
    return (
      <View style={[styles.mapShell, style]} onLayout={onLayout}>
        <Text style={styles.hint}>El mapa de paradas está disponible en la versión web.</Text>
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
