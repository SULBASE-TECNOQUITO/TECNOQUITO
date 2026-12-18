import * as Location from "expo-location";
import type { Coords, GeoFix } from "./geo";

export type { Coords, GeoFix } from "./geo";

/** Centro por defecto: Quito (mismo valor que en geo.ts). */
export const QUITO_CENTER: Coords = { latitude: -0.1807, longitude: -78.4678 };
export const DEFAULT_MAP_ZOOM = 16;
export const CITY_MAP_ZOOM = 13;

export {
  mapsNavigateUrl,
  mapsViewUrl,
  openMapsUrl,
  openPhoneCall,
  openWhatsApp,
} from "./geo";

async function ensureForegroundPermission(): Promise<void> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") {
    throw new Error("Permite el acceso a la ubicación en Ajustes para usar el mapa.");
  }
}

/** GPS en app nativa (Android / iOS). */
export async function getCurrentCoords(): Promise<GeoFix> {
  await ensureForegroundPermission();
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
  };
}

/** Observa GPS mientras la app está en primer plano. */
export function watchCoords(
  onFix: (fix: GeoFix) => void,
  onError?: (error: Error) => void,
): () => void {
  let subscription: Location.LocationSubscription | null = null;
  let cancelled = false;

  void (async () => {
    try {
      await ensureForegroundPermission();
      if (cancelled) return;
      subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 15,
          timeInterval: 15_000,
        },
        (pos) => {
          onFix({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
      );
    } catch (err) {
      if (!cancelled) {
        onError?.(err instanceof Error ? err : new Error("No se pudo obtener la ubicación"));
      }
    }
  })();

  return () => {
    cancelled = true;
    void subscription?.remove();
    subscription = null;
  };
}