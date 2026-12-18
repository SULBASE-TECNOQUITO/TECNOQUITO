import { betterAuth } from "better-auth";
import { bearer, captcha } from "better-auth/plugins";
import { socialProvidersConfig } from "./auth-providers";
import { queueMailWithLink } from "./mail";

function authTrustedOrigins(env: Env): string[] {
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const origins = new Set<string>([base]);
  if (base.includes("127.0.0.1") || base.includes("localhost")) {
    origins.add("http://localhost:8081");
    origins.add("http://127.0.0.1:8081");
    origins.add("http://localhost:8082");
    origins.add("http://127.0.0.1:8082");
  }
  return [...origins];
}

export function createAuth(env: Env) {
  const secret = env.TURNSTILE_SECRET?.trim();
  return betterAuth({
    database: env.DB,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: authTrustedOrigins(env),
    ...socialProvidersConfig(env),
    // Sesión de 30 días que se renueva a diario mientras la app se use (por defecto eran 7 días).
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      sendResetPassword: async ({ user, url }) => {
        const name = (user.name || "").trim();
        await queueMailWithLink(env, user.email, "Restablece tu contraseña", {
          title: "Restablece tu contraseña",
          preheader: "Elige una nueva clave para entrar a TecnoQuito.",
          intro: name
            ? `Hola ${name}, recibimos una solicitud para restablecer tu contraseña. Usa el botón para elegir una nueva.`
            : "Recibimos una solicitud para restablecer tu contraseña. Usa el botón para elegir una nueva.",
          link: url,
          cta: "Elegir nueva contraseña",
          outro: "El enlace vence en 1 hora. Si no pediste este cambio, puedes ignorar este correo.",
        });
      },
    },
    user: {
      additionalFields: {
        role: { type: "string", required: true, defaultValue: "client", input: false },
        phone: { type: "string", required: false, input: false },
        active: { type: "boolean", required: false, defaultValue: true, input: false },
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google", "microsoft"],
      },
    },
    advanced: {
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: env.BETTER_AUTH_URL.startsWith("https://"),
      },
    },
    plugins: [
      bearer(),
      ...(secret
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: secret,
              endpoints: ["/sign-in/email", "/request-password-reset"],
            }),
          ]
        : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const ROLES = new Set(["client", "technician", "supervisor"]);

export function isRole(value: string): boolean {
  return ROLES.has(value);
}
