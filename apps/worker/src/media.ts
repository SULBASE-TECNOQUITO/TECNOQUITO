const encoder = new TextEncoder();

async function hmac(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export async function presign(env: Env, origin: string, key: string, contentType: string): Promise<{
  key: string;
  uploadUrl: string;
  expiresIn: number;
}> {
  const exp = Date.now() + 10 * 60 * 1000;
  const payload = `${exp}|${key}|${contentType}`;
  const token = `${payload}|${await hmac(env.BETTER_AUTH_SECRET, payload)}`;
  const uploadUrl = `${origin}/v1/media/upload?token=${encodeURIComponent(token)}`;
  return { key, uploadUrl, expiresIn: 600 };
}

export async function readUploadToken(env: Env, token: string): Promise<{ key: string; contentType: string } | null> {
  return readMediaToken(env, token);
}

const reportPdfPath = "/v1/media/report.pdf";

export async function signReportPdfUrl(env: Env, origin: string, key: string): Promise<string> {
  const payload = `${Date.now() + 5 * 60 * 1000}|${key}|application/pdf`;
  const signature = await hmac(env.BETTER_AUTH_SECRET, `read-report-pdf|${payload}`);
  return `${origin}${reportPdfPath}?token=${encodeURIComponent(`${payload}|${signature}`)}`;
}

export async function readReportPdfToken(env: Env, token: string): Promise<string | null> {
  return (await readMediaToken(env, token, "read-report-pdf|"))?.key ?? null;
}

async function readMediaToken(env: Env, token: string, signaturePrefix = ""): Promise<{ key: string; contentType: string } | null> {
  const parts = token.split("|");
  if (parts.length !== 4) return null;
  const [exp, key, contentType, sig] = parts as [string, string, string, string];
  if (!/^\d+$/.test(exp) || Number(exp) <= Date.now()) return null;
  const payload = `${exp}|${key}|${contentType}`;
  const expected = await hmac(env.BETTER_AUTH_SECRET, signaturePrefix + payload);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  return { key, contentType };
}

/** Images stay small; Word templates/reports can be larger. */
export function maxUploadBytes(key: string): number {
  if (key.startsWith("templates/") || key.startsWith("reports/") || key.startsWith("checkout-documents/")) return 8_000_000;
  return 2_000_000;
}

export async function putObject(env: Env, key: string, bytes: ArrayBuffer, contentType: string): Promise<void> {
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType } });
}

export async function getObject(env: Env, key: string): Promise<R2ObjectBody | null> {
  return env.MEDIA.get(key);
}
