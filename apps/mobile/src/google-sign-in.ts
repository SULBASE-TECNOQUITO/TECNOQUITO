import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { apiUrl } from "./api";

WebBrowser.maybeCompleteAuthSession();

export type SocialProvider = "google" | "microsoft";

export type AuthProviders = { google: boolean; microsoft: boolean };

const noProviders: AuthProviders = { google: false, microsoft: false };

export async function loadAuthProviders(): Promise<AuthProviders> {
  const base = apiUrl();
  if (!base) return noProviders;
  try {
    const response = await fetch(`${base}/v1/auth/providers`);
    if (!response.ok) return noProviders;
    const data = (await response.json()) as Partial<AuthProviders>;
    return {
      google: Boolean(data.google),
      microsoft: Boolean(data.microsoft),
    };
  } catch {
    return noProviders;
  }
}

export async function beginSocialSignInWeb(
  provider: SocialProvider,
  callbackPath = "/oauth-callback",
): Promise<void> {
  if (Platform.OS !== "web" || typeof window === "undefined") {
    throw new Error("El inicio social web solo está disponible en el navegador.");
  }
  const base = apiUrl();
  if (!base) throw new Error("API no configurada");
  const callbackURL = `${window.location.origin}${callbackPath}`;
  const response = await fetch(`${base}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ provider, callbackURL }),
  });
  if (!response.ok) throw new Error("Este inicio de sesión no está disponible en el servidor.");
  const data = (await response.json()) as { url?: string };
  if (!data.url) throw new Error("No se pudo iniciar el inicio de sesión");
  window.location.assign(data.url);
}

export function googleWebClientId(): string {
  return (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "").trim();
}

export async function beginGoogleSignInWeb(callbackPath = "/oauth-callback"): Promise<void> {
  return beginSocialSignInWeb("google", callbackPath);
}

export async function signInWithGoogleIdToken(idToken: string): Promise<string> {
  const base = apiUrl();
  if (!base) throw new Error("API no configurada");
  const response = await fetch(`${base}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({
      provider: "google",
      idToken: { token: idToken },
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message || "No se pudo entrar con Google");
  }
  const token = response.headers.get("set-auth-token");
  if (!token) throw new Error("El servidor no entregó la sesión");
  return token;
}

type GetSessionBody = {
  session?: { token?: string };
  user?: { role?: string };
};

/** Tras OAuth web (cookie de sesión en el mismo sitio), obtiene el Bearer. */
export async function bearerFromOAuthSession(): Promise<string | null> {
  const base = apiUrl();
  if (!base) return null;
  const response = await fetch(`${base}/api/auth/get-session`, {
    method: "GET",
    credentials: Platform.OS === "web" ? "include" : "omit",
    headers: { origin: base },
  });
  const headerToken = response.headers.get("set-auth-token");
  if (headerToken) return headerToken;
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as GetSessionBody | null;
  if (body?.session?.token && body.user?.role) return body.session.token;
  return null;
}