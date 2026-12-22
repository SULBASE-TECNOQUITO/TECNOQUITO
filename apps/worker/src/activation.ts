import type { Auth } from "./auth";
import { queueMailWithLink } from "./mail";

function authBase(env: Env): string {
  const origin = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return origin.endsWith("/api/auth") ? origin : `${origin}/api/auth`;
}

function appOrigin(env: Env): string {
  return env.BETTER_AUTH_URL.replace(/\/$/, "").replace(/\/api\/auth$/, "");
}

/** Token de reset (mismo formato que Better Auth) + correo con enlace. */
export async function sendActivationLink(
  env: Env,
  auth: Auth,
  opts: {
    userId: string;
    email: string;
    name: string;
    kind: "invite-technician" | "invite-client" | "invite-admin" | "reset";
    /** Horas de validez del enlace. */
    expiresInHours?: number;
  },
): Promise<void> {
  const ctx = await auth.$context;
  const token = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const hours = opts.expiresInHours ?? (opts.kind === "reset" ? 1 : 24 * 7);
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000);
  await ctx.internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: opts.userId,
    expiresAt,
  });

  const callbackURL = encodeURIComponent(`${appOrigin(env)}/reset-password`);
  const link = `${authBase(env)}/reset-password/${token}?callbackURL=${callbackURL}`;

  if (opts.kind === "reset") {
    await queueMailWithLink(env, opts.email, "Restablece tu contraseña", {
      title: "Restablece tu contraseña",
      preheader: "Elige una nueva clave para entrar a TecnoQuito.",
      intro: `Hola ${opts.name}, recibimos una solicitud para restablecer tu contraseña. Usa el botón para elegir una nueva.`,
      link,
      cta: "Elegir nueva contraseña",
      outro: "El enlace vence en 1 hora. Si no pediste este cambio, puedes ignorar este correo.",
    });
    return;
  }

  const roleLabel =
    opts.kind === "invite-technician"
      ? "técnico"
      : opts.kind === "invite-admin"
        ? "administrador"
        : "cliente";
  await queueMailWithLink(env, opts.email, "Activa tu cuenta TecnoQuito", {
    title: "Activa tu cuenta",
    preheader: `Tu cuenta de ${roleLabel} en TecnoQuito ya está lista.`,
    intro: `Hola ${opts.name}, oficina te creó una cuenta de ${roleLabel} en TecnoQuito. Actívala y define tu contraseña para empezar.`,
    link,
    cta: "Activar cuenta",
    outro: "Después podrás entrar con tu correo y esa contraseña. El enlace es válido por 7 días.",
  });
}
