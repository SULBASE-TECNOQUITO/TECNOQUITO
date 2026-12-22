import { handleAdmin } from "./admin";
import { authProvidersPublic } from "./auth-providers";
import { createAuth } from "./auth";
import { handleBusiness } from "./business";
import { handleMcp } from "./mcp";
import { createOnboardingCompany } from "./onboarding";
import {
  acceptMyTerms,
  bootstrapSupervisor,
  changeMyPassword,
  getMe,
  getTerms,
  inviteUser,
  setMyNotifications,
  setUserImage,
  updateMe,
  updateTerms,
} from "./users";
import { localCorsPreflight, maybeLocalCors } from "./local-cors";

function log(fields: Record<string, string | number | boolean>) {
  console.log(JSON.stringify(fields));
}

async function health(env: Env, requestId: string): Promise<Response> {
  try {
    const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    if (row?.ok !== 1) {
      log({ requestId, route: "/health", status: 503, storage: "d1" });
      return Response.json({ ok: false, storage: "d1" }, { status: 503 });
    }
    log({ requestId, route: "/health", status: 200, storage: "d1" });
    return new Response(JSON.stringify({ ok: true, storage: "d1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
  } catch {
    console.error(JSON.stringify({ requestId, route: "/health", status: 503, storage: "d1" }));
    return Response.json({ ok: false, storage: "d1" }, { status: 503 });
  }
}

async function handleRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const requestId = crypto.randomUUID();

    if (url.pathname === "/mcp" || url.pathname.startsWith("/mcp/")) {
      const response = await handleMcp(request, env, ctx);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return health(env, requestId);
    }

    if (request.method === "GET" && url.pathname === "/v1/auth/providers") {
      return Response.json(authProvidersPublic(env));
    }

    if (url.pathname.startsWith("/api/auth/")) {
      const response = await createAuth(env).handler(request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "POST" && url.pathname === "/v1/setup") {
      const response = await bootstrapSupervisor(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "POST" && url.pathname === "/v1/users/invite") {
      const response = await inviteUser(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    const userImage = url.pathname.match(/^\/v1\/users\/([^/]+)\/image$/);
    if (request.method === "PUT" && userImage) {
      const response = await setUserImage(env, request, decodeURIComponent(userImage[1]!));
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "GET" && url.pathname === "/v1/me") {
      const response = await getMe(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "PUT" && url.pathname === "/v1/me") {
      const response = await updateMe(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "POST" && url.pathname === "/v1/me/password") {
      const response = await changeMyPassword(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "POST" && url.pathname === "/v1/me/notifications") {
      const response = await setMyNotifications(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "POST" && url.pathname === "/v1/me/terms") {
      const response = await acceptMyTerms(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "POST" && url.pathname === "/v1/onboarding/company") {
      const response = await createOnboardingCompany(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "GET" && url.pathname === "/v1/terms") {
      const response = await getTerms(env);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    if (request.method === "PUT" && url.pathname === "/v1/terms") {
      const response = await updateTerms(env, request);
      log({ requestId, route: url.pathname, status: response.status });
      return response;
    }

    const admin = await handleAdmin(request, env);
    if (admin) {
      log({ requestId, route: url.pathname, status: admin.status });
      return admin;
    }

    const business = await handleBusiness(request, env);
    if (business) {
      log({ requestId, route: url.pathname, status: business.status });
      return business;
    }

    if (url.pathname.startsWith("/v1/") || url.pathname.startsWith("/api/")) {
      log({ requestId, route: url.pathname, status: 404 });
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    const asset = await env.ASSETS.fetch(request);
    log({ requestId, route: url.pathname, status: asset.status });
    return asset;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const preflight = localCorsPreflight(request, env);
    if (preflight) return preflight;
    const response = await handleRequest(request, env, ctx);
    return maybeLocalCors(request, env, response);
  },
} satisfies ExportedHandler<Env>;
