const visitOrder = ["requested", "scheduled", "en_route", "on_site", "completed"] as const;
const supplyOrder = ["requested", "preparing", "dispatched", "delivered"] as const;

/** Ventana en que el cliente puede adjuntar al pedido tras crearlo (10 min). */
export const CLIENT_EDIT_WINDOW_MS = 10 * 60 * 1000;

function indexOf(list: readonly string[], value: string): number {
  return list.indexOf(value);
}

export function canCancelVisit(status: string): boolean {
  return status === "requested" || status === "scheduled";
}

/** Cliente: solo mientras sigue en solicitado y dentro de 10 min. */
export function clientCanEditTicket(input: {
  visitStatus: string | null;
  supplyStatus: string | null;
  createdAt: string | null | undefined;
  nowMs?: number;
}): boolean {
  const open = input.visitStatus === "requested" || input.supplyStatus === "requested";
  if (!open) return false;
  if (!input.createdAt) return false;
  const created = Date.parse(input.createdAt);
  if (Number.isNaN(created)) return false;
  const now = input.nowMs ?? Date.now();
  return now - created < CLIENT_EDIT_WINDOW_MS;
}

export function canReassignVisit(status: string): boolean {
  return status === "requested" || status === "scheduled";
}

export function canTransitionVisit(from: string, to: string): boolean {
  if (to === "cancelled") return canCancelVisit(from);
  const fromIdx = indexOf(visitOrder, from);
  const toIdx = indexOf(visitOrder, to);
  if (fromIdx < 0 || toIdx < 0) return false;
  return toIdx === fromIdx + 1;
}

export function canTransitionSupply(from: string, to: string): boolean {
  if (to === "cancelled") return from === "requested" || from === "preparing";
  const fromIdx = indexOf(supplyOrder, from);
  const toIdx = indexOf(supplyOrder, to);
  if (fromIdx < 0 || toIdx < 0) return false;
  return toIdx === fromIdx + 1;
}

export type Role = "client" | "technician" | "admin" | "supervisor";

/** Roles con acceso al panel de oficina (/office). */
export function isOfficeRole(role: string): role is "admin" | "supervisor" {
  return role === "admin" || role === "supervisor";
}

/** Superadmin: control exclusivo de configuración, precios, términos, equipo y admins. */
export function isSuperAdmin(role: string): boolean {
  return role === "supervisor";
}

/** Quién puede pedir esa transición. La máquina de estados se valida aparte. */
export function roleAllowsTransition(role: Role, from: string, to: string, kind: "visit" | "supply"): boolean {
  if (isOfficeRole(role)) return true;
  if (role === "client") return to === "cancelled";
  if (role === "technician" && kind === "visit") {
    return to !== "cancelled" && to !== "scheduled" && from !== "requested";
  }
  return false;
}
