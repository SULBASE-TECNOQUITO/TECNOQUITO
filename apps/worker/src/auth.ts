import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, captcha } from "better-auth/plugins";
import { socialProvidersConfig, turnstileEnabled } from "./auth-providers";
import { queueMailWithLink } from "./mail";
import { isStrongPassword, PASSWORD_RULE_MESSAGE } from "./password-policy";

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
  const captchaOn = turnstileEnabled(env);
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
      disableSignUp: false,
      requireEmailVerification: true,
      minPasswordLength: 8,
      onPasswordReset: async ({ user }) => {
        if (!user.emailVerified) {
          await env.DB.prepare(`update "user" set emailVerified = 1, updatedAt = ? where id = ?`)
            .bind(new Date().toISOString(), user.id)
            .run();
        }
      },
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
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        const name = (user.name || "").trim();
        await queueMailWithLink(env, user.email, "Verifica tu correo en TecnoQuito", {
          title: "Verifica tu correo",
          preheader: "Confirma tu correo para activar tu cuenta de cliente en TecnoQuito.",
          intro: name
            ? `Hola ${name}, gracias por registrarte en TecnoQuito. Confirma tu correo para activar tu cuenta.`
            : "Gracias por registrarte en TecnoQuito. Confirma tu correo para activar tu cuenta.",
          link: url,
          cta: "Verificar correo",
          outro: "Después podrás iniciar sesión y completar tu número de celular. Si no creaste esta cuenta, ignora este correo.",
        });
      },
    },
    user: {
      // Envía enlace de verificación al correo nuevo vía emailVerification.sendVerificationEmail.
      changeEmail: {
        enabled: true,
        updateEmailWithoutVerification: false,
      },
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
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const password =
          ctx.path === "/sign-up/email"
            ? String(ctx.body?.password ?? "")
            : ctx.path === "/reset-password"
              ? String(ctx.body?.newPassword ?? "")
              : null;
        if (password !== null && !isStrongPassword(password)) {
          throw new APIError("BAD_REQUEST", { message: PASSWORD_RULE_MESSAGE });
        }
      }),
    },
    plugins: [
      bearer(),
      ...(captchaOn && secret
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: secret,
              endpoints: ["/sign-in/email", "/sign-up/email", "/request-password-reset"],
            }),
          ]
        : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const ROLES = new Set(["client", "technician", "admin", "supervisor"]);

export function isRole(value: string): boolean {
  return ROLES.has(value);
}
