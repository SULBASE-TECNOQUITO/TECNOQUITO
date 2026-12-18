function trimSecret(value: string | undefined) {
  return value?.trim() || "";
}

export function googleSocialProvider(env: Env) {
  const clientId = trimSecret(env.GOOGLE_CLIENT_ID);
  const clientSecret = trimSecret(env.GOOGLE_CLIENT_SECRET);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret } as const;
}

export function microsoftSocialProvider(env: Env) {
  const clientId = trimSecret(env.MICROSOFT_CLIENT_ID);
  const clientSecret = trimSecret(env.MICROSOFT_CLIENT_SECRET);
  if (!clientId || !clientSecret) return null;
  const tenantId = trimSecret(env.MICROSOFT_TENANT_ID) || "common";
  return { clientId, clientSecret, tenantId } as const;
}

export function authProvidersPublic(env: Env) {
  return {
    google: Boolean(googleSocialProvider(env)),
    microsoft: Boolean(microsoftSocialProvider(env)),
  };
}

export function socialProvidersConfig(env: Env) {
  const google = googleSocialProvider(env);
  const microsoft = microsoftSocialProvider(env);
  const socialProviders = {
    ...(google ? { google } : {}),
    ...(microsoft ? { microsoft } : {}),
  };
  return Object.keys(socialProviders).length > 0 ? { socialProviders } : {};
}