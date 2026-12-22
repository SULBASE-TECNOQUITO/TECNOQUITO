/**
 * Sube a Cloudflare (staging) los secretos del ítem 1Password del worker.
 * Requiere: op CLI autenticado, CLOUDFLARE_API_TOKEN (o op://Tecnoquito/ci/credential).
 */
import { execSync } from "node:child_process";

const ITEM = "jx3f6s6zz65sktuxsh6ymdev4m";
const KEYS = [
  { key: "BETTER_AUTH_SECRET", field: "credential" },
  { key: "TURNSTILE_SECRET", field: "TURNSTILE_SECRET" },
  { key: "TURNSTILE_SITE_KEY", field: "TURNSTILE_SITE_KEY" },
  { key: "RESEND_API_KEY", field: "RESEND_API_KEY" },
  { key: "GOOGLE_CLIENT_ID", field: "GOOGLE_CLIENT_ID" },
  { key: "GOOGLE_CLIENT_SECRET", field: "GOOGLE_CLIENT_SECRET" },
  { key: "MICROSOFT_CLIENT_ID", field: "MICROSOFT_CLIENT_ID" },
  { key: "MICROSOFT_CLIENT_SECRET", field: "MICROSOFT_CLIENT_SECRET" },
];

function opRead(entry) {
  const ref = `op://Tecnoquito/${ITEM}/${entry.field}`;
  const value = execSync(`op read "${ref}"`, { encoding: "utf8" }).trim();
  if (!value) throw new Error(`Vacío: ${entry.key}`);
  return [entry.key, value];
}

const out = Object.fromEntries(KEYS.map((k) => opRead(k)));
const json = JSON.stringify(out);
execSync(`npx wrangler secret bulk --env staging`, { input: json, stdio: ["pipe", "inherit", "inherit"] });
console.log("Secretos staging sincronizados:", Object.keys(out).join(", "));