import type { StyleProp, ViewStyle } from "react-native";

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

export type RouteStopsMapProps = {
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