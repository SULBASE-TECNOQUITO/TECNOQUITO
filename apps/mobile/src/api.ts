export const apiUrl = () => (process.env.EXPO_PUBLIC_API_URL || "").replace(/\/$/, "");

export function authHeaders(token: string | null, json = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (json) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function api<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const headers = new Headers(authHeaders(token, Boolean(init?.body)));
  if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  const response = await fetch(`${apiUrl()}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "La solicitud falló");
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function signIn(email: string, password: string): Promise<string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiUrl()) headers.origin = apiUrl();
  const response = await fetch(`${apiUrl()}/api/auth/sign-in/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error("Correo o clave incorrectos");
  const token = response.headers.get("set-auth-token");
  if (!token) throw new Error("El servidor no entregó la sesión");
  return token;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiUrl()) headers.origin = apiUrl();
  const response = await fetch(`${apiUrl()}/api/auth/request-password-reset`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, redirectTo: `${apiUrl() || ""}/reset-password` }),
  });
  if (!response.ok) throw new Error("No se pudo pedir el correo");
}

export async function loadSession(token: string): Promise<{ role: string; name: string; email: string }> {
  const body = await api<{ user?: { role?: string; name?: string; email?: string } } | null>(
    "/api/auth/get-session",
    token,
  );
  if (!body?.user?.role) throw new Error("Sesión no válida");
  return { role: body.user.role, name: body.user.name ?? "", email: body.user.email ?? "" };
}

const roleHome: Record<string, string> = {
  client: "/client",
  technician: "/tech",
  supervisor: "/office",
};

export function homeFor(role: string): string {
  return roleHome[role] ?? "/";
}

const roleLabel: Record<string, string> = {
  client: "Cliente",
  technician: "Técnico",
  supervisor: "Oficina",
};

export function surfaceFor(role: string): string {
  return roleLabel[role] ?? "TecnoQuito";
}

export type Ticket = {
  id: string;
  number: string;
  type: string;
  visit_status: string | null;
  supply_status: string | null;
  company_id: string;
  location_id: string;
  equipment_id: string;
};

export function loadTickets(token: string): Promise<{ tickets: Ticket[] }> {
  return api("/v1/tickets", token);
}

export type Row = Record<string, unknown>;

export function loadList(token: string, path: "/v1/companies" | "/v1/locations" | "/v1/equipment"): Promise<{ items: Row[] }> {
  return api(path, token);
}

export function loadModels(token: string): Promise<{ models: Row[] }> {
  return api("/v1/models", token);
}

export function createTicket(
  token: string,
  body: { companyId: string; locationId: string; equipmentId: string; type: "corrective" | "preventive" | "supplies" },
): Promise<{ id: string; number: string }> {
  return api("/v1/tickets", token, { method: "POST", body: JSON.stringify(body) });
}

export function transitionTicket(token: string, id: string, to: string): Promise<{ id: string; status: string }> {
  return api(`/v1/tickets/${id}/transition`, token, { method: "POST", body: JSON.stringify({ to }) });
}

export function inviteUser(
  token: string,
  body: { email: string; name: string; role: "client" | "technician" | "supervisor"; phone?: string },
): Promise<{ id: string; role: string }> {
  return api("/v1/users/invite", token, { method: "POST", body: JSON.stringify(body) });
}

export function clusterRoutes(token: string): Promise<{ groups: unknown[] }> {
  return api("/v1/routes/cluster", token, { method: "POST", body: "{}" });
}

export function publishRoute(token: string, date: string, groups: unknown[]): Promise<{ date: string; status: string }> {
  return api("/v1/routes/publish", token, { method: "POST", body: JSON.stringify({ date, groups }) });
}
