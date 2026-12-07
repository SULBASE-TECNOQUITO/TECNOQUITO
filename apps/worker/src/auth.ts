import { betterAuth } from "better-auth";
import { bearer, captcha } from "better-auth/plugins";
import { queueMail } from "./mail";

export function createAuth(env: Env) {
  const secret = env.TURNSTILE_SECRET?.trim();
  return betterAuth({
    database: env.DB,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.BETTER_AUTH_URL],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      sendResetPassword: async ({ user, url }) => {
        await queueMail(env, user.email, "Restablece tu contraseña", url);
      },
    },
    user: {
      additionalFields: {
        role: { type: "string", required: true, defaultValue: "client", input: false },
        phone: { type: "string", required: false, input: false },
        active: { type: "boolean", required: false, defaultValue: true, input: false },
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
