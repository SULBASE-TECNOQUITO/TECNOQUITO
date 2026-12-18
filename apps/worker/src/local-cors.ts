const LOCAL_EXPO_ORIGINS = new Set([
  "http://localhost:8081",
  "http://127.0.0.1:8081",
  "http://localhost:8082",
  "http://127.0.0.1:8082",
]);

function isLocalWorker(env: Env): boolean {
  const base = String(env.BETTER_AUTH_URL || "");
  return base.includes("127.0.0.1") || base.includes("localhost");
}

export function localCorsPreflight(request: Request, env: Env): Response | null {
  if (!isLocalWorker(env) || request.method !== "OPTIONS") return null;
  const origin = request.headers.get("Origin");
  if (!origin || !LOCAL_EXPO_ORIGINS.has(origin)) return null;
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers": "authorization, content-type",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export function maybeLocalCors(request: Request, env: Env, response: Response): Response {
  if (!isLocalWorker(env)) return response;
  const origin = request.headers.get("Origin");
  if (!origin || !LOCAL_EXPO_ORIGINS.has(origin)) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.set("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}