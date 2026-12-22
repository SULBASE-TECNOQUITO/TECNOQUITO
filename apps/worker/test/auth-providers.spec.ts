import { describe, expect, it } from "vitest";
import {
  authProvidersPublic,
  googleSocialProvider,
  microsoftSocialProvider,
  socialProvidersConfig,
} from "../src/auth-providers";

describe("auth-providers", () => {
  it("omits Google when secrets missing", () => {
    const env = { GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" } as Env;
    expect(googleSocialProvider(env)).toBeNull();
    expect(authProvidersPublic(env)).toEqual({ google: false, microsoft: false, turnstileSiteKey: null });
  });

  it("enables Google when id and secret set", () => {
    const env = {
      GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "secret",
    } as Env;
    expect(googleSocialProvider(env)?.clientId).toBe("id.apps.googleusercontent.com");
    expect(authProvidersPublic(env)).toEqual({ google: true, microsoft: false, turnstileSiteKey: null });
  });

  it("enables Microsoft with default tenant common", () => {
    const env = {
      MICROSOFT_CLIENT_ID: "ms-id",
      MICROSOFT_CLIENT_SECRET: "ms-secret",
    } as Env;
    expect(microsoftSocialProvider(env)?.tenantId).toBe("common");
    expect(authProvidersPublic(env)).toEqual({ google: false, microsoft: true, turnstileSiteKey: null });
    expect(socialProvidersConfig(env).socialProviders?.microsoft?.clientId).toBe("ms-id");
  });

  it("publica la site key solo cuando también hay secreto", () => {
    const env = {
      TURNSTILE_SECRET: "secret",
      TURNSTILE_SITE_KEY: "site-key",
    } as Env;
    expect(authProvidersPublic(env).turnstileSiteKey).toBe("site-key");
    expect(authProvidersPublic({ TURNSTILE_SECRET: "secret" } as Env).turnstileSiteKey).toBeNull();
  });
});