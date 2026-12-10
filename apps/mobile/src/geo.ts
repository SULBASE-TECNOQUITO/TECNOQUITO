import { Linking, Platform } from "react-native";
import { toWhatsAppNumber } from "./phone-countries";

export type Coords = { latitude: number; longitude: number };
export type GeoFix = Coords & { accuracy?: number | null };

/** Centro por defecto: Quito. */
export const QUITO_CENTER: Coords = { latitude: -0.1807, longitude: -78.4678 };
export const DEFAULT_MAP_ZOOM = 16;
export const CITY_MAP_ZOOM = 13;

/** GPS del navegador (PWA / web). */
export function getCurrentCoords(): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocalización no disponible en este dispositivo"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        reject(new Error(err.message || "No se pudo obtener la ubicación"));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

/**
 * Observa GPS mientras la PWA está abierta. Devuelve función para cancelar.
 * En segundo plano / con la app cerrada el navegador suele dejar de emitir.
 */
export function watchCoords(
  onFix: (fix: GeoFix) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onError?.(new Error("Geolocalización no disponible en este dispositivo"));
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    (pos) => {
      onFix({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
    },
    (err) => {
      onError?.(new Error(err.message || "No se pudo obtener la ubicación"));
    },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 },
  );
  return () => {
    navigator.geolocation.clearWatch(id);
  };
}

export function mapsViewUrl(coords: Coords): string {
  const q = `${coords.latitude},${coords.longitude}`;
  return `https://www.google.com/maps?q=${encodeURIComponent(q)}`;
}

export function mapsNavigateUrl(coords: Coords): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`;
}

export async function openMapsUrl(url: string): Promise<void> {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await Linking.openURL(url);
}

export async function openPhoneCall(phone: string): Promise<void> {
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return;
  await Linking.openURL(`tel:${digits}`);
}

export async function openWhatsApp(phone: string, message?: string): Promise<void> {
  const digits = toWhatsAppNumber(phone);
  if (!digits) return;
  const url = message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await Linking.openURL(url);
}
