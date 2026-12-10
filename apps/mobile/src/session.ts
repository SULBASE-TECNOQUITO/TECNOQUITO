import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const key = "tecnoquito.session";

export type Profile = {
  id?: string;
  role: string;
  name: string;
  email: string;
  phone?: string | null;
  image?: string | null;
};

let profile: Profile | null = null;

export function rememberProfile(next: Profile): void {
  profile = next;
}

export function currentProfile(): Profile | null {
  return profile;
}

export async function saveToken(token: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.setItem(key, token);
    // Pide al navegador que no borre el almacenamiento del sitio (sesión) por falta de espacio o inactividad.
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* no es crítico */
    }
    return;
  }
  await SecureStore.setItemAsync(key, token);
}

export async function readToken(): Promise<string | null> {
  if (Platform.OS === "web") return localStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}

export async function clearToken(): Promise<void> {
  profile = null;
  if (Platform.OS === "web") {
    localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
