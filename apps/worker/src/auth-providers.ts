export function googleSocialProvider(env: Env) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret } as const;
}

export function authProvidersPublic(env: Env) {
  return {
    google: Boolean(googleSocialProvider(env)),
  };
}