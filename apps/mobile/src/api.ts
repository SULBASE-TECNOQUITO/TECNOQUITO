export const apiUrl = () => (process.env.EXPO_PUBLIC_API_URL || "").replace(/\/$/, "");

async function mediaUuid(): Promise<string> {
  const { randomUUID } = await import("expo-crypto");
  return randomUUID();
}

export function authHeaders(token: string | null, json = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (json) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** true cuando el servidor rechazó la sesión (401/403 o sesión vacía); false para fallos de red o 5xx. */
export function isAuthError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 401 || err.status === 403;
  return err instanceof Error && err.message === "Sesión no válida";
}

async function api<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const headers = new Headers(authHeaders(token, Boolean(init?.body)));
  if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  const response = await fetch(`${apiUrl()}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(body?.error ?? "La solicitud falló", response.status);
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function authJsonHeaders(captchaToken?: string): Record<string, string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiUrl()) headers.origin = apiUrl();
  if (captchaToken) headers["x-captcha-response"] = captchaToken;
  return headers;
}

export async function signIn(email: string, password: string, captchaToken?: string): Promise<string> {
  const headers = authJsonHeaders(captchaToken);
  const response = await fetch(`${apiUrl()}/api/auth/sign-in/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { code?: string; message?: string; error?: string } | null;
    const code = body?.code || body?.error || "";
    const message = (body?.message || "").toLowerCase();
    if (code === "EMAIL_NOT_VERIFIED" || message.includes("email not verified") || message.includes("not verified")) {
      throw new Error("Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.");
    }
    if (code === "MISSING_RESPONSE" || message.includes("captcha")) {
      throw new Error("Completa la verificación anti-bots e inténtalo de nuevo.");
    }
    throw new Error("Correo o clave incorrectos");
  }
  const token = response.headers.get("set-auth-token");
  if (!token) throw new Error("El servidor no entregó la sesión");
  return token;
}

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
  captchaToken?: string;
}): Promise<void> {
  const headers = authJsonHeaders(input.captchaToken);
  const callbackURL = `${apiUrl() || (typeof window !== "undefined" ? window.location.origin : "")}/oauth-callback`;
  const response = await fetch(`${apiUrl()}/api/auth/sign-up/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: input.name,
      email: input.email,
      password: input.password,
      callbackURL,
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { code?: string; message?: string; error?: string } | null;
    const code = body?.code || body?.error || "";
    const message = (body?.message || "").toLowerCase();
    if (
      response.status === 422 ||
      code === "USER_ALREADY_EXISTS" ||
      message.includes("already exists") ||
      message.includes("already registered")
    ) {
      return;
    }
    if (code === "MISSING_RESPONSE" || message.includes("captcha")) {
      throw new Error("Completa la verificación anti-bots e inténtalo de nuevo.");
    }
    throw new Error(body?.message || body?.error || "No se pudo crear la cuenta");
  }
}

export async function requestPasswordReset(email: string, captchaToken?: string): Promise<void> {
  const headers = authJsonHeaders(captchaToken);
  const response = await fetch(`${apiUrl()}/api/auth/request-password-reset`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, redirectTo: `${apiUrl() || ""}/reset-password` }),
  });
  if (!response.ok) throw new Error("No se pudo pedir el correo");
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<void> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiUrl()) headers.origin = apiUrl();
  const response = await fetch(`${apiUrl()}/api/auth/reset-password`, {
    method: "POST",
    headers,
    body: JSON.stringify({ token, newPassword }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string; error?: string } | null;
    throw new Error(body?.message || body?.error || "No se pudo guardar la contraseña");
  }
}

export type Me = {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string | null;
  image: string | null;
  signatureKey?: string | null;
  company: { id: string; name: string; ruc: string | null } | null;
  notificationsEnabled: boolean;
  termsAcceptedAt?: string | null;
  termsVersion?: string | null;
  locationConsentAt?: string | null;
  currentTermsVersion?: string;
  requiresTermsAcceptance?: boolean;
  requiresPhone?: boolean;
  pendingCompanyLink?: boolean;
};

export type TermsDoc = {
  version: string;
  content: string;
  updatedAt: string | null;
};

export const TEXT_MAX = 500;

export async function loadSession(token: string): Promise<{
  id?: string;
  role: string;
  name: string;
  email: string;
  phone?: string | null;
  image?: string | null;
}> {
  const body = await api<{
    user?: {
      id?: string;
      role?: string;
      name?: string;
      email?: string;
      phone?: string | null;
      image?: string | null;
    };
  } | null>("/api/auth/get-session", token);
  if (!body?.user?.role) throw new Error("Sesión no válida");
  return {
    id: body.user.id,
    role: body.user.role,
    name: body.user.name ?? "",
    email: body.user.email ?? "",
    phone: body.user.phone ?? null,
    image: body.user.image ?? null,
  };
}

export function loadMe(token: string): Promise<Me> {
  return api("/v1/me", token);
}

export function updateMe(
  token: string,
  body: {
    name: string;
    phone?: string | null;
    image?: string | null;
    signatureKey?: string | null;
  },
): Promise<Me> {
  return api("/v1/me", token, { method: "PUT", body: JSON.stringify(body) });
}

export function changeMyPassword(
  token: string,
  body: { currentPassword: string; newPassword: string },
): Promise<{ ok: boolean }> {
  return api("/v1/me/password", token, { method: "POST", body: JSON.stringify(body) });
}

export async function requestEmailChange(token: string, newEmail: string): Promise<void> {
  const callbackURL = `${apiUrl() || (typeof window !== "undefined" ? window.location.origin : "")}/?emailChanged=1`;
  await api("/api/auth/change-email", token, {
    method: "POST",
    body: JSON.stringify({ newEmail, callbackURL }),
  });
}

export function setMyNotifications(
  token: string,
  body: { enabled: boolean; token?: string; platform?: string },
): Promise<{ notificationsEnabled: boolean }> {
  return api("/v1/me/notifications", token, { method: "POST", body: JSON.stringify(body) });
}

export function loadTerms(token?: string): Promise<TermsDoc> {
  return api("/v1/terms", token ?? "");
}

export function updateTerms(
  token: string,
  body: { content: string; requireReacceptance?: boolean },
): Promise<TermsDoc> {
  return api("/v1/terms", token, { method: "PUT", body: JSON.stringify(body) });
}

export function acceptMyTerms(
  token: string,
  body: { acceptTerms: boolean; acceptLocation?: boolean },
): Promise<{ ok: boolean; termsVersion: string; termsAcceptedAt: string; locationConsentAt: string | null }> {
  return api("/v1/me/terms", token, { method: "POST", body: JSON.stringify(body) });
}

const roleHome: Record<string, string> = {
  client: "/client",
  technician: "/tech",
  admin: "/office",
  supervisor: "/office",
};

export function homeFor(role: string): string {
  return roleHome[role] ?? "/";
}

export function createMyCompany(
  token: string,
  body: {
    companyType: "natural" | "juridica";
    name: string;
    ruc: string;
    provinceId: string;
    cantonId: string;
    address: string;
    locationLabel?: string;
  },
): Promise<{
  company: { id: string; name: string; ruc: string; company_type: "natural" | "juridica" };
  locationId: string;
}> {
  return api("/v1/onboarding/company", token, { method: "POST", body: JSON.stringify(body) });
}

export function postAuthRoute(
  me: Pick<Me, "requiresTermsAcceptance" | "requiresPhone" | "pendingCompanyLink"> | null | undefined,
  role: string,
): string {
  if (me?.requiresTermsAcceptance) return "/terms";
  if (me?.requiresPhone) return "/complete-phone";
  if (me?.pendingCompanyLink) return "/setup-company";
  return homeFor(role);
}

const roleLabel: Record<string, string> = {
  client: "Cliente",
  technician: "Técnico",
  admin: "Administrador",
  supervisor: "Superadmin",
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
  company_name?: string;
  location_label?: string;
  address?: string;
  equipment_name?: string;
  technician_id?: string | null;
  technician_name?: string | null;
  created_at?: string;
  delivery_photo_key?: string | null;
  scheduled_at?: string | null;
  urgency?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  location_notes?: string | null;
  location_phone?: string | null;
  location_access_contact?: string | null;
  location_access_contact_title?: string | null;
  contact_name?: string | null;
  equipment_serial?: string | null;
  equipment_verification_required?: number;
  equipment_verified_at?: string | null;
  equipment_image_keys_json?: string | null;
  /** Fotos que el cliente subió al crear el requerimiento. */
  request_photos_json?: string | null;
  notes?: string | null;
  parts_bringing_json?: string | null;
};

export function loadTickets(token: string): Promise<{ tickets: Ticket[] }> {
  return api("/v1/tickets", token);
}

export type EquipmentVerification = {
  status: "verified" | "correction" | "review" | "reported";
  equipmentName?: string;
};

export function verifyVisitEquipment(token: string, id: string, serial: string, action: "check" | "confirm" | "report", reason?: string) {
  return api<EquipmentVerification>(`/v1/tickets/${encodeURIComponent(id)}/verify-equipment`, token, {
    method: "POST", body: JSON.stringify({ serial, action, reason }),
  });
}

export type AppNotification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  ticket_id?: string | null;
  read_at?: string | null;
  created_at: string;
};

export function loadNotifications(
  token: string,
  unreadOnly = false,
): Promise<{ notifications: AppNotification[]; unread: number }> {
  return api(`/v1/notifications${unreadOnly ? "?unread=1" : ""}`, token);
}

export function markNotificationRead(token: string, id: string): Promise<{ id: string }> {
  return api(`/v1/notifications/${encodeURIComponent(id)}/read`, token, { method: "POST" });
}

export type OrgHq = {
  label: string;
  address: string;
  latitude: number;
  longitude: number;
  updated_at?: string;
};

export function loadOrgHq(token: string): Promise<OrgHq> {
  return api("/v1/org/hq", token);
}

export function saveOrgHq(
  token: string,
  body: { label: string; address: string; latitude: number; longitude: number },
): Promise<OrgHq> {
  return api("/v1/org/hq", token, { method: "PUT", body: JSON.stringify(body) });
}

export type Row = Record<string, unknown>;

export type CompanyListItem = {
  id: string;
  name: string;
  ruc: string | null;
  company_type: "natural" | "juridica" | null;
  created_at: string;
  contact_user_id?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  contact_image?: string | null;
};

export type CompanyLocation = {
  id: string;
  company_id: string;
  label: string;
  address: string;
  province_id: string;
  canton_id: string;
  province_name?: string;
  canton_name?: string;
  notes?: string | null;
  access_contact?: string | null;
  access_contact_title?: string | null;
  phone?: string | null;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  created_at: string;
};

export type CompanyEquipment = {
  id: string;
  company_id: string;
  location_id?: string | null;
  location_label?: string | null;
  model_id: string;
  serial: string;
  /** 1 si el equipo viene de asignación de inventario (alquiler/compra Tecnoquito). */
  inventory_managed?: number;
  status: string;
  contract_preventive: number;
  next_preventive_at?: string | null;
  created_at: string;
  model_name?: string;
  model_brand?: string;
  model_image_keys_json?: string;
};

export type CompanyDetail = {
  company: CompanyListItem;
  locations: CompanyLocation[];
  equipment: CompanyEquipment[];
};

export type GeoProvince = { id: string; name: string };
export type GeoCanton = { id: string; province_id: string; name: string };

export type LocationInput = {
  label: string;
  address: string;
  provinceId: string;
  cantonId: string;
  notes?: string | null;
  accessContact?: string | null;
  accessContactTitle?: string | null;
  phone?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type EquipmentInput = {
  locationId: string;
  modelId: string;
  serial: string;
  status?: "operational" | "attention" | "down";
  contractPreventive?: boolean;
};

export type UpdateCompanyInput = {
  name: string;
  companyType?: "natural" | "juridica" | null;
  ruc?: string | null;
  contactName?: string;
  email?: string;
  phone?: string | null;
};

export function loadList(token: string, path: "/v1/companies" | "/v1/locations" | "/v1/equipment"): Promise<{ items: Row[] }> {
  return api(path, token);
}

export function loadCompanies(token: string): Promise<{ items: CompanyListItem[] }> {
  return api("/v1/companies", token);
}

export function loadCompany(token: string, id: string): Promise<CompanyDetail> {
  return api(`/v1/companies/${encodeURIComponent(id)}`, token);
}

export type CreateCompanyInput = {
  name: string;
  companyType: "natural" | "juridica";
  ruc: string;
  phone: string;
  email: string;
  contactName?: string;
};

export function createCompany(
  token: string,
  body: CreateCompanyInput,
): Promise<{
  id: string;
  name: string;
  ruc: string;
  companyType: "natural" | "juridica";
  inviteOk: boolean;
  message: string;
  userId: string | null;
}> {
  return api("/v1/companies", token, { method: "POST", body: JSON.stringify(body) });
}

export function updateCompanyAvatar(
  token: string,
  companyId: string,
  imageKey: string | null,
): Promise<{ contactUserId: string; imageKey: string | null }> {
  return api(`/v1/companies/${encodeURIComponent(companyId)}/avatar`, token, {
    method: "PUT",
    body: JSON.stringify({ imageKey }),
  });
}

export function updateCompany(token: string, companyId: string, body: UpdateCompanyInput): Promise<{ id: string }> {
  return api(`/v1/companies/${encodeURIComponent(companyId)}`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export type AdminAccessListItem = {
  id: string;
  name: string;
  ruc: string | null;
  company_type: string | null;
  contact_user_id: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  email_verified: number | null;
  contact_active: number | null;
};

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  active: boolean;
  createdAt: string;
};

export function loadAdmins(token: string): Promise<{ admins: AdminAccount[] }> {
  return api("/v1/admin/admins", token);
}

export function createAdminAccount(
  token: string,
  body: { name: string; email: string; phone?: string | null },
): Promise<AdminAccount & { inviteOk: boolean; message: string }> {
  return api("/v1/admin/admins", token, { method: "POST", body: JSON.stringify(body) });
}

export function setAdminAccountActive(
  token: string,
  userId: string,
  active: boolean,
): Promise<{ id: string; active: boolean }> {
  return api(`/v1/admin/admins/${encodeURIComponent(userId)}`, token, {
    method: "PATCH",
    body: JSON.stringify({ active }),
  });
}

export function loadAdminAccessList(token: string, q = ""): Promise<{ items: AdminAccessListItem[] }> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return api(`/v1/admin/companies/access${query}`, token);
}

export type AdminCompanyAccess = {
  company: {
    id: string;
    name: string;
    ruc: string | null;
    company_type: string | null;
    created_at: string;
  };
  contact: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    emailVerified: number | boolean;
    active: number | boolean;
  } | null;
};

export function loadAdminCompanyAccess(token: string, companyId: string): Promise<AdminCompanyAccess> {
  return api(`/v1/admin/companies/${encodeURIComponent(companyId)}/access`, token);
}

export function adminSendPasswordReset(token: string, userId: string): Promise<{ ok: true }> {
  return api(`/v1/admin/users/${encodeURIComponent(userId)}/send-password-reset`, token, { method: "POST" });
}

export function adminResendClientInvite(token: string, userId: string): Promise<{ ok: true }> {
  return api(`/v1/admin/users/${encodeURIComponent(userId)}/resend-invite`, token, { method: "POST" });
}

export function adminUpdateUserEmail(
  token: string,
  userId: string,
  body: { email: string; notify?: boolean; supervisorPassword: string },
): Promise<{ id: string; email: string }> {
  return api(`/v1/admin/users/${encodeURIComponent(userId)}/email`, token, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function adminUpdateClientContact(
  token: string,
  userId: string,
  body: { contactName: string; phone?: string | null },
): Promise<{ id: string; name: string; phone: string | null }> {
  return api(`/v1/admin/users/${encodeURIComponent(userId)}/contact`, token, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function adminUpdateCompanyLegal(
  token: string,
  companyId: string,
  body: {
    name: string;
    companyType: "natural" | "juridica" | null;
    ruc: string | null;
    contactName?: string;
    phone?: string | null;
    confirmModify: boolean;
  },
): Promise<{ id: string }> {
  return api(`/v1/admin/companies/${encodeURIComponent(companyId)}/legal`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function loadGeo(token: string): Promise<{ provinces: GeoProvince[]; cantons: GeoCanton[] }> {
  return api("/v1/geo", token);
}

export type ServiceRate = { enabled: boolean; cents: number | null };
export type ServicePrices = {
  enabled: boolean;
  provinces: Record<string, ServiceRate>;
  cantons: Record<string, ServiceRate>;
};

export function loadServicePrices(token: string): Promise<ServicePrices> {
  return api("/v1/admin/service-prices", token);
}

export function saveServicePrices(token: string, settings: ServicePrices): Promise<ServicePrices> {
  return api("/v1/admin/service-prices", token, { method: "PUT", body: JSON.stringify(settings) });
}

export function createLocation(token: string, companyId: string, body: LocationInput): Promise<{ id: string }> {
  return api(`/v1/companies/${encodeURIComponent(companyId)}/locations`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateLocation(token: string, locationId: string, body: LocationInput): Promise<{ id: string }> {
  return api(`/v1/locations/${encodeURIComponent(locationId)}`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteLocation(token: string, locationId: string): Promise<void> {
  return api(`/v1/locations/${encodeURIComponent(locationId)}`, token, { method: "DELETE" });
}

export function createEquipment(
  token: string,
  companyId: string,
  body: EquipmentInput,
): Promise<{ id: string }> {
  return api(`/v1/companies/${encodeURIComponent(companyId)}/equipment`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateEquipment(token: string, equipmentId: string, body: EquipmentInput): Promise<{ id: string }> {
  return api(`/v1/equipment/${encodeURIComponent(equipmentId)}`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function updateEquipmentLocation(
  token: string,
  equipmentId: string,
  locationId: string,
): Promise<{ id: string }> {
  return api(`/v1/equipment/${encodeURIComponent(equipmentId)}`, token, {
    method: "PUT",
    body: JSON.stringify({ locationId }),
  });
}

export function deleteEquipment(token: string, equipmentId: string): Promise<void> {
  return api(`/v1/equipment/${encodeURIComponent(equipmentId)}`, token, { method: "DELETE" });
}

export function loadModels(token: string): Promise<{ models: Row[] }> {
  return api("/v1/models", token);
}

export type CatalogLookup = { id: string; name: string; protected: number };

export type CatalogProduct = {
  id: string;
  sku: string;
  name: string;
  category_id: string;
  category_name?: string;
  brand_id: string;
  brand_name?: string;
  series_id: string | null;
  series_name?: string | null;
  ppm: number | null;
  max_format_id: string | null;
  max_format_name?: string | null;
  unit_cost: number | null;
  sale_price: number;
  list_price?: number | null;
  stock_qty: number | null;
  in_stock: number;
  /** Impresoras con alquiler activo (lista de productos). */
  rented_qty?: number;
  /** Impresoras vendidas / asignadas en compra (lista de productos). */
  sold_qty?: number;
  description?: string;
  image_key?: string | null;
  rating?: number;
  sold_last_month?: number;
};

export type CatalogProductInput = {
  sku: string;
  name: string;
  categoryId: string;
  brandId: string;
  seriesId?: string | null;
  ppm?: number | null;
  maxFormatId?: string | null;
  unitCost?: number | null;
  salePrice: number;
  listPrice?: number | null;
  description?: string;
  imageKey?: string | null;
  rating?: number;
  soldLastMonth?: number;
};

export type CatalogLookupKind = "categories" | "brands" | "series" | "formats";

export function loadCatalogLookup(token: string, kind: CatalogLookupKind): Promise<{ items: CatalogLookup[] }> {
  return api(`/v1/catalog/${kind}`, token);
}

export function createCatalogLookup(
  token: string,
  kind: CatalogLookupKind,
  name: string,
): Promise<CatalogLookup> {
  return api(`/v1/catalog/${kind}`, token, { method: "POST", body: JSON.stringify({ name }) });
}

export function deleteCatalogLookup(token: string, kind: CatalogLookupKind, id: string): Promise<void> {
  return api(`/v1/catalog/${kind}/${encodeURIComponent(id)}`, token, { method: "DELETE" });
}

export function receiveInventoryPrinters(token: string, input: {
  id: string;
  productId: string;
  serials: string[];
}) {
  return api<{ count: number }>("/v1/catalog/inventory?action=receive-printers", token, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function loadCatalogProducts(
  token: string,
  options?: { fresh?: boolean },
): Promise<{ products: CatalogProduct[] }> {
  const query = options?.fresh ? `?_=${Date.now()}` : "";
  return api(`/v1/catalog/products${query}`, token, options?.fresh ? { cache: "no-store" } : undefined);
}

export type PrinterInventoryUnit = {
  serial: string;
  rental_id: string | null;
  kind: "rent" | "sale" | null;
  in_stock: number;
  retired_at?: string | null;
  received_at: string | null;
  received_by: string | null;
  company_name: string | null;
  location_label: string | null;
  starts_on: string | null;
  ends_on: string | null;
  assigned_at: string | null;
  assigned_by: string | null;
  linked_at: string | null;
  linked_by: string | null;
  document_number?: string | null;
  document_key?: string | null;
  checkout_id?: string | null;
};

export function loadPrinterInventory(token: string, productId: string) {
  return api<{ items: PrinterInventoryUnit[] }>(`/v1/printer-rentals?productId=${encodeURIComponent(productId)}`, token);
}

export type RetireReasonCode = "danio_fisico" | "obsolescencia" | "perdida_robo" | "costo_reparable" | "otro";

export type RetireEligibility = {
  serial: string;
  productName: string;
  inStock: boolean;
  rental: {
    id: string;
    kind: "rent" | "sale";
    companyName: string;
    locationLabel: string | null;
  } | null;
};

export function loadRetireEligibility(token: string, serial: string) {
  return api<{ unit: RetireEligibility }>(
    `/v1/printer-rentals?action=retire-eligibility&serial=${encodeURIComponent(serial)}`,
    token,
  );
}

export function registerOperationalRetire(
  token: string,
  input: {
    retireId: string;
    serial: string;
    reasonCode: RetireReasonCode;
    observations: string;
    photos: string[];
  },
) {
  return api<{ ok: true; id: string }>("/v1/printer-rentals?action=operational-retire", token, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function uploadRetirePhoto(
  token: string,
  retireId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const key = `retirements/${retireId}/evidence-${(await mediaUuid()).slice(0, 8)}.${ext}`;
  return uploadMediaKey(token, key, file, contentType);
}

export type ActivePrinterRental = {
  rental_id: string;
  serial: string;
  kind: "rent" | "sale";
  product_id: string;
  company_name: string;
  location_label: string;
  assigned_by_name: string | null;
  starts_on: string;
  ends_on: string | null;
  assigned_at: string | null;
};

export function lookupActivePrinterRental(token: string, serial: string) {
  return api<{ rental: ActivePrinterRental }>(
    `/v1/printer-rentals?action=active-rental&serial=${encodeURIComponent(serial)}`, token,
  );
}

export type PrinterRentalEvent = {
  id: string;
  action: "assign" | "renew" | "return";
  created_at: string;
  actor_name: string | null;
  company_name: string;
  previous_ends_on: string | null;
  ends_on: string | null;
  starts_on?: string | null;
};

export function loadPrinterRentalHistory(token: string, serial: string) {
  return api<{ items: PrinterRentalEvent[] }>(`/v1/printer-rentals?action=history&serial=${encodeURIComponent(serial)}`, token);
}

export type MachineHistoryItem = {
  id: string;
  kind: "stock_in" | "stock_out" | "stock_return" | "assign" | "renew" | "return" | "visit" | "operational_retire";
  reason_code?: string | null;
  created_at: string;
  actor_name: string | null;
  company_name?: string | null;
  location_label?: string | null;
  rental_kind?: "rent" | "sale" | null;
  starts_on?: string | null;
  ends_on?: string | null;
  previous_ends_on?: string | null;
  ticket_number?: string | null;
  ticket_type?: string | null;
  visit_status?: string | null;
  counter_bn?: number | null;
  counter_color?: number | null;
  observations?: string | null;
  photo_count?: number | null;
  photo_keys?: string[];
};

export function loadPrinterMachineHistory(token: string, serial: string) {
  return api<{ items: MachineHistoryItem[] }>(
    `/v1/printer-rentals?action=machine-history&serial=${encodeURIComponent(serial)}`,
    token,
  );
}

export function loadPrinterLastCounters(token: string, serial: string) {
  return api<{ counter_bn: number | null; counter_color: number | null }>(
    `/v1/printer-rentals?action=last-counters&serial=${encodeURIComponent(serial)}`,
    token,
  );
}

export function updatePrinterRental(
  token: string,
  rentalId: string,
  action:
    | {
        type: "return";
        counterBn?: number | null;
        counterColor?: number | null;
        observations?: string;
        photos: string[];
        counterCorrection?: boolean;
        receiptMode?: "with_report" | "without_report";
      }
    | {
        type: "renew";
        endsOn: string | null;
        previousEndsOn: string | null;
        counterBn?: number | null;
        counterColor?: number | null;
        observations?: string;
        photos?: string[];
        counterCorrection?: boolean;
        receiptMode?: "with_report" | "without_report";
      },
) {
  const receiptFields = {
    counterBn: action.counterBn ?? null,
    counterColor: action.counterColor ?? null,
    observations: action.observations ?? "",
    photos: action.type === "return" ? action.photos : (action.photos ?? []),
    counterCorrection: action.counterCorrection === true,
    receiptMode: action.receiptMode ?? "with_report",
  };
  const payload =
    action.type === "return"
      ? { rentalId, ...receiptFields }
      : { rentalId, endsOn: action.endsOn, previousEndsOn: action.previousEndsOn, ...receiptFields };
  return api<{ ok: true }>(`/v1/printer-rentals?action=${action.type}`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadReturnReceiptPhoto(
  token: string,
  rentalId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const key = `returns/${rentalId}/receipt-${(await mediaUuid()).slice(0, 8)}.${ext}`;
  return uploadMediaKey(token, key, file, contentType);
}

export function lookupInventorySerial(token: string, serial: string) {
  return api<{ unit: { serial: string; product_id: string; in_stock: number; retired_at?: string | null } | null }>(
    `/v1/catalog/inventory?code=${encodeURIComponent(serial)}&kind=serial`, token,
  );
}

export function assignPrinterRental(token: string, input: {
  serial: string; companyId: string; locationId: string | null; startsOn?: string; endsOn: string | null;
  documentNumber: string; documentKey: string;
  kind: "rent" | "sale";
}) {
  return api<{ id: string }>("/v1/printer-rentals", token, { method: "POST", body: JSON.stringify(input) });
}

export type CheckoutStockItem = { serial: string; model: string };

export function loadCheckoutStock(token: string) {
  return api<{ items: CheckoutStockItem[] }>("/v1/printer-rentals?action=checkout-stock", token);
}

export function loadPrinterCheckout(token: string, id: string) {
  return api<{
    checkout: {
      id: string; kind: "rent" | "sale"; document_number: string; document_key: string;
      company_name: string; location_label: string | null; starts_on: string; ends_on: string | null;
    };
    items: CheckoutStockItem[];
  }>(`/v1/printer-rentals?action=checkout-detail&id=${encodeURIComponent(id)}`, token);
}

export function registerPrinterCheckout(token: string, input: {
  checkoutId: string; serials: string[]; companyId: string; locationId: string | null;
  kind: "rent" | "sale"; startsOn?: string; endsOn: string | null; documentNumber: string; documentKey: string;
}) {
  return api<{ id: string; count: number }>("/v1/printer-rentals?action=checkout", token, {
    method: "POST", body: JSON.stringify(input),
  });
}

export function lookupInventoryCode(token: string, code: string) {
  return api<{ product: { id: string } | null }>(
    `/v1/catalog/inventory?code=${encodeURIComponent(code)}`, token,
  );
}

export function receiveInventorySupply(token: string, input: {
  id: string;
  productId: string;
  quantity: number;
  barcode?: string;
}) {
  return api<{ ok: true }>("/v1/catalog/inventory", token, {
    method: "POST",
    body: JSON.stringify({ ...input, direction: 1 }),
  });
}

export function loadCatalogProduct(token: string, id: string): Promise<{ product: CatalogProduct }> {
  return api(`/v1/catalog/products/${encodeURIComponent(id)}`, token);
}

export function loadCatalogSalesContact(token: string): Promise<{ phone: string | null }> {
  return api("/v1/catalog/sales-contact", token);
}

export function createCatalogProduct(token: string, body: CatalogProductInput): Promise<{ id: string; sku: string; name: string }> {
  return api("/v1/catalog/products", token, { method: "POST", body: JSON.stringify(body) });
}

export function updateCatalogProduct(
  token: string,
  id: string,
  body: CatalogProductInput,
): Promise<{ id: string; sku: string; name: string }> {
  return api(`/v1/catalog/products/${encodeURIComponent(id)}`, token, { method: "PUT", body: JSON.stringify(body) });
}

export function mediaObjectUrl(key: string): string {
  return `${apiUrl()}/v1/media/object?key=${encodeURIComponent(key)}`;
}

/** Descarga un objeto de media con sesión (p. ej. plantillas Word privadas). */
export function requestReportPdfUrl(token: string, ticketId: string): Promise<{ url: string }> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/report/pdf`, token, { method: "POST" });
}

export async function fetchMediaBlob(token: string, key: string): Promise<Blob> {
  const response = await fetch(`${apiUrl()}/v1/media/object?key=${encodeURIComponent(key)}`, {
    headers: authHeaders(token),
  });
  if (!response.ok) throw new Error("No se pudo abrir el archivo");
  return response.blob();
}

async function uploadMediaKey(
  token: string,
  key: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const signed = await api<{ key: string; uploadUrl: string }>("/v1/media/presign", token, {
    method: "POST",
    body: JSON.stringify({ key, contentType }),
  });
  const uploaded = await fetch(signed.uploadUrl, {
    method: "PUT",
    headers: { "content-type": contentType },
    body: file,
  });
  if (!uploaded.ok) throw new Error(contentType === "application/pdf" ? "No se pudo subir el PDF" : "No se pudo subir la imagen");
  return signed.key;
}

export async function uploadCheckoutDocument(token: string, file: Blob | ArrayBuffer): Promise<string> {
  return uploadMediaKey(token, `checkout-documents/${await mediaUuid()}.pdf`, file, "application/pdf");
}

function imageExt(contentType: string): string {
  return contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
}

export async function uploadCatalogImage(
  token: string,
  productId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const key = `catalog/products/${productId}/photo-${(await mediaUuid()).slice(0, 8)}.${imageExt(contentType)}`;
  return uploadMediaKey(token, key, file, contentType);
}

export async function uploadContactImage(
  token: string,
  contactUserId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const key = `contacts/${contactUserId}/photo-${(await mediaUuid()).slice(0, 8)}.${imageExt(contentType)}`;
  return uploadMediaKey(token, key, file, contentType);
}

export async function uploadProfileImage(
  token: string,
  userId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const key = `profiles/${userId}/photo-${(await mediaUuid()).slice(0, 8)}.${imageExt(contentType)}`;
  return uploadMediaKey(token, key, file, contentType);
}

export async function uploadProfileSignature(
  token: string,
  userId: string,
  file: ArrayBuffer,
  contentType: string,
  assetId: string,
): Promise<string> {
  const key = `profiles/${userId}/signature-${assetId}.${imageExt(contentType)}`;
  return uploadMediaKey(token, key, file, contentType);
}

export function createTicket(
  token: string,
  body: {
    companyId: string;
    locationId: string;
    equipmentId: string;
    type: "corrective" | "preventive" | "supplies";
    notes?: string | null;
    urgency?: "normal" | "urgent" | null;
    requestPhotos?: string[] | null;
    scheduledAt?: string | null;
    contactOverride?: {
      accessContact?: string;
      accessContactTitle?: string;
      phone?: string;
      notes?: string;
    };
  },
): Promise<{ id: string; number: string }> {
  return api("/v1/tickets", token, { method: "POST", body: JSON.stringify(body) });
}

export async function uploadTicketRequestPhoto(
  token: string,
  ticketId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const key = `tickets/${ticketId}/request-${(await mediaUuid()).slice(0, 8)}.${imageExt(contentType)}`;
  return uploadMediaKey(token, key, file, contentType);
}

export function setTicketRequestPhotos(
  token: string,
  ticketId: string,
  photos: string[],
): Promise<{ id: string; photos: string[] }> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/request-photos`, token, {
    method: "PUT",
    body: JSON.stringify({ photos }),
  });
}

export function transitionTicket(
  token: string,
  id: string,
  to: string,
  note?: string,
  deliveryPhotoKey?: string,
): Promise<{ id: string; status: string }> {
  return api(`/v1/tickets/${id}/transition`, token, {
    method: "POST",
    body: JSON.stringify({
      to,
      ...(note ? { note } : {}),
      ...(deliveryPhotoKey ? { deliveryPhotoKey } : {}),
    }),
  });
}

/** Foto de entrega (prueba de entrega) para pedidos de suministros. */
export async function uploadDeliveryPhoto(
  token: string,
  ticketId: string,
  file: Blob | ArrayBuffer,
  contentType: string,
): Promise<string> {
  const key = `tickets/${ticketId}/delivery-${(await mediaUuid()).slice(0, 8)}.${imageExt(contentType)}`;
  return uploadMediaKey(token, key, file, contentType);
}

export type TicketLiveLocationResponse = {
  active: boolean;
  status: string | null;
  location: {
    technicianId: string;
    name: string;
    latitude: number;
    longitude: number;
    updatedAt: string;
  } | null;
};

export function loadTicketLiveLocation(
  token: string,
  ticketId: string,
): Promise<TicketLiveLocationResponse> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/live-location`, token);
}

export function updateTicket(
  token: string,
  id: string,
  body: {
    notes?: string | null;
    partsBringing?: string[] | null;
    urgency?: "normal" | "urgent" | null;
    scheduledAt?: string | null;
  },
): Promise<{ id: string }> {
  return api(`/v1/tickets/${encodeURIComponent(id)}`, token, { method: "PUT", body: JSON.stringify(body) });
}

export type ReportTemplate = {
  id: string;
  kind: "corrective" | "preventive" | string;
  slot: number;
  name: string;
  file_key?: string | null;
  file_name?: string | null;
  extracted_text?: string;
  prompt: string;
  selected: number | boolean;
  updated_at?: string;
};

export type VisitReport = {
  ticket_id: string;
  template_id: string;
  symptom: string;
  tasks_json: string;
  technical_notes: string;
  parts: string;
  counter_bn: number | null;
  counter_color: number | null;
  minutes: number | null;
  photos_json: string;
  signature_key: string | null;
  signer_name: string;
  signer_title: string;
  status: "draft" | "submitted" | string;
  rendered_md: string;
  updated_at?: string;
  checklist_json?: string;
  toner_levels_json?: string;
  toner_type?: string;
  worn_parts?: string;
  observations?: string;
  result?: string;
  arrived_at?: string | null;
  left_at?: string | null;
  payment_method?: string;
  payment_other?: string;
  payment_proof_key?: string | null;
  tech_signature_key?: string | null;
  output_docx_key?: string | null;
};

export type VisitReportListItem = {
  ticket_id: string;
  status: string;
  updated_at: string;
  left_at?: string | null;
  arrived_at?: string | null;
  signer_name?: string;
  payment_method?: string;
  result?: string;
  output_docx_key?: string | null;
  ticket_number: string;
  ticket_type: string;
  visit_status?: string | null;
  company_name: string;
  location_label: string;
  equipment_name: string;
  equipment_serial?: string | null;
  technician_name?: string | null;
};

export function loadVisitReports(token: string): Promise<{ reports: VisitReportListItem[] }> {
  return api("/v1/visit-reports", token);
}

export type EquipmentHistoryItem = {
  ticket_id: string;
  ticket_number: string;
  ticket_type: string;
  visit_status: string | null;
  created_at: string;
  updated_at: string;
  notes?: string | null;
  technician_name?: string | null;
  report_status?: string | null;
  symptom?: string | null;
  result?: string | null;
  observations?: string | null;
  arrived_at?: string | null;
  left_at?: string | null;
  report_updated_at?: string | null;
  location_id?: string | null;
  location_label?: string | null;
  location_snapshot_json?: string | null;
};

export type EquipmentHistoryEquipment = {
  id: string;
  serial: string;
  company_id: string;
  location_id: string | null;
  model_name?: string;
  model_brand?: string | null;
  company_name?: string;
  location_label?: string | null;
  inventory_managed?: number | boolean;
};

export type EquipmentActiveTicket = {
  id: string;
  number: string;
  type: string;
};

export function loadEquipmentHistory(
  token: string,
  equipmentId: string,
): Promise<{
  equipment: EquipmentHistoryEquipment;
  items: EquipmentHistoryItem[];
  activeTicket: EquipmentActiveTicket | null;
}> {
  return api(`/v1/equipment/${encodeURIComponent(equipmentId)}/history`, token);
}

export function loadReportTemplates(token: string): Promise<{ templates: ReportTemplate[] }> {
  return api("/v1/report-templates", token);
}

export function updateReportTemplate(
  token: string,
  id: string,
  body: {
    name: string;
    prompt: string;
    selected?: boolean;
    fileKey?: string | null;
    fileName?: string | null;
    extractedText?: string | null;
  },
): Promise<{ id: string }> {
  return api(`/v1/report-templates/${encodeURIComponent(id)}`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function uploadTemplateDocx(token: string, templateId: string, file: Blob): Promise<string> {
  const key = `templates/${templateId}/plantilla-${(await mediaUuid()).slice(0, 8)}.docx`;
  return uploadMediaKey(
    token,
    key,
    file,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
}

export type TicketEvent = {
  status: string;
  at: string;
  actor_id?: string | null;
};

export function loadTicketReport(
  token: string,
  ticketId: string,
): Promise<{
  report: VisitReport | null;
  template: ReportTemplate | null;
  ticket: Ticket;
  events: TicketEvent[];
}> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/report`, token);
}

export function suggestTicketReport(
  token: string,
  ticketId: string,
  body?: {
    symptom?: string;
    tasks?: string[];
    technicalNotes?: string;
    parts?: string;
    counterBn?: number | null;
    counterColor?: number | null;
  },
): Promise<{
  tasks: string[];
  technicalNotes: string;
  symptom: string;
  rendered?: string;
  templateId?: string;
  templateFile?: string | null;
}> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/report/suggest`, token, {
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });
}

export function saveTicketReport(
  token: string,
  ticketId: string,
  body: {
    symptom?: string;
    tasks?: string[];
    technicalNotes?: string;
    parts?: string;
    counterBn?: number | null;
    counterColor?: number | null;
    minutes?: number | null;
    photos?: string[];
    signatureKey?: string | null;
    signerName?: string;
    signerTitle?: string;
    rendered?: string;
    checklist?: Record<string, boolean>;
    tonerLevels?: Record<string, string>;
    tonerType?: string;
    wornParts?: string;
    observations?: string;
    result?: string;
    paymentMethod?: string;
    paymentOther?: string;
    paymentProofKey?: string | null;
    outputPdfKey?: string | null;
    submit?: boolean;
  },
): Promise<{ ticketId: string; status: string; rendered: string }> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/report`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function uploadReportAsset(
  token: string,
  ticketId: string,
  kind: "photo" | "signature" | "pdf",
  file: Blob | ArrayBuffer,
  contentType: string,
  assetId?: string,
): Promise<string> {
  const ext =
    kind === "pdf"
      ? "pdf"
      : contentType.includes("png")
        ? "png"
        : contentType.includes("webp")
          ? "webp"
          : "jpg";
  const key = `reports/${ticketId}/${kind}-${assetId ?? (await mediaUuid()).slice(0, 8)}.${ext}`;
  return uploadMediaKey(token, key, file, contentType);
}

export function attachReportPdf(
  token: string,
  ticketId: string,
  outputPdfKey: string,
): Promise<{ ticketId: string; outputPdfKey: string }> {
  return api(`/v1/tickets/${encodeURIComponent(ticketId)}/report/pdf`, token, {
    method: "PUT",
    body: JSON.stringify({ outputPdfKey }),
  });
}

export function inviteUser(
  token: string,
  body: { email: string; name: string; phone: string },
): Promise<{ id: string; role: string }> {
  return api("/v1/users/invite", token, { method: "POST", body: JSON.stringify(body) });
}

export function setUserImage(
  token: string,
  userId: string,
  image: string,
): Promise<{ id: string; image: string | null }> {
  return api(`/v1/users/${encodeURIComponent(userId)}/image`, token, {
    method: "PUT",
    body: JSON.stringify({ image }),
  });
}

export type Technician = {
  id: string;
  name: string;
  email: string;
  specialty?: string;
  active?: boolean;
};

export function loadTechnicians(token: string): Promise<{ technicians: Technician[] }> {
  return api("/v1/technicians", token);
}

export type TeamTechnician = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  image?: string | null;
  specialty?: string;
  createdAt?: string;
  lastAssignedAt?: string | null;
  accessAllowed: boolean;
};

export function loadTeamTechnicians(token: string): Promise<{ technicians: TeamTechnician[] }> {
  return api("/v1/team/technicians", token);
}

export function loadTeamTechnician(
  token: string,
  id: string,
): Promise<{ technician: TeamTechnician }> {
  return api(`/v1/team/technicians/${encodeURIComponent(id)}`, token);
}

export function setTechnicianAccess(
  token: string,
  id: string,
  accessAllowed: boolean,
): Promise<{ id: string; accessAllowed: boolean }> {
  return api(`/v1/team/technicians/${encodeURIComponent(id)}/access`, token, {
    method: "PUT",
    body: JSON.stringify({ accessAllowed }),
  });
}

export type TechnicianLocation = {
  technicianId: string;
  name: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  ticketId?: string | null;
  updatedAt: string;
};

export function reportTechnicianLocation(
  token: string,
  body: { latitude: number; longitude: number; accuracy?: number | null; ticketId?: string | null },
): Promise<{ updatedAt: string }> {
  return api("/v1/technician/location", token, { method: "POST", body: JSON.stringify(body) });
}

export function loadTechnicianLocations(
  token: string,
  technicianId?: string | null,
): Promise<{ locations: TechnicianLocation[] }> {
  const query = technicianId ? `?technicianId=${encodeURIComponent(technicianId)}` : "";
  return api(`/v1/technician-locations${query}`, token);
}

export function clusterRoutes(token: string): Promise<{ groups: unknown[] }> {
  return api("/v1/routes/cluster", token, { method: "POST", body: "{}" });
}

export type RoutePublishGroup = {
  id?: string;
  technicianId: string;
  ticketIds: string[];
  /** Horas HH:mm alineadas con ticketIds (opcional). */
  times?: string[];
};

export function publishRoute(
  token: string,
  date: string,
  groups: RoutePublishGroup[],
): Promise<{ date: string; status: string; groups?: number }> {
  return api("/v1/routes/publish", token, { method: "POST", body: JSON.stringify({ date, groups }) });
}

export type RoutePlanGroup = {
  id?: string;
  technicianId?: string | null;
  ticketIds?: string[];
};

export function loadRoutePlan(
  token: string,
  date: string,
): Promise<{ date: string; status: string; publishedAt?: string | null; groups: RoutePlanGroup[] }> {
  return api(`/v1/routes/plan?date=${encodeURIComponent(date)}`, token);
}
