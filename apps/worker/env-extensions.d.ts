/** Secretos opcionales (Wrangler solo tipa los de `secrets.required`). */
interface Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  MICROSOFT_CLIENT_ID?: string;
  MICROSOFT_CLIENT_SECRET?: string;
  MICROSOFT_TENANT_ID?: string;
  /** Clave pública del widget. El captcha solo se exige cuando también está TURNSTILE_SECRET. */
  TURNSTILE_SITE_KEY?: string;
}