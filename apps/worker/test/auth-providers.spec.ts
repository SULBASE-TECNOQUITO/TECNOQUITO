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
    expect(authProvidersPublic(env)).toEqual({ google: false, microsoft: false });
  });

  it("enables Google when id and secret set", () => {
    const env = {
      GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "secret",
    } as Env;
    expect(googleSocialProvider(env)?.clientId).toBe("id.apps.googleusercontent.com");
    expect(authProvidersPublic(env)).toEqual({ google: true, microsoft: false });
  });

  it("enables Microsoft with default tenant common", () => {
    const env = {
      MICROSOFT_CLIENT_ID: "ms-id",
      MICROSOFT_CLIENT_SECRET: "ms-secret",
    } as Env;
    expect(microsoftSocialProvider(env)?.tenantId).toBe("common");
    expect(authProvidersPublic(env)).toEqual({ google: false, microsoft: true });
    expect(socialProvidersConfig(env).socialProviders?.microsoft?.clientId).toBe("ms-id");
  });
});