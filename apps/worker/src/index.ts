import { createAuth } from "./auth";
import { handleBusiness } from "./business";
import { bootstrapSupervisor, inviteUser } from "./users";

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

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const requestId = crypto.randomUUID();

    if (request.method === "GET" && url.pathname === "/health") {
      return health(env, requestId);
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
  },
} satisfies ExportedHandler<Env>;
