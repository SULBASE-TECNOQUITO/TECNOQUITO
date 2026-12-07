const visitOrder = ["requested", "scheduled", "en_route", "on_site", "completed"] as const;
const supplyOrder = ["requested", "preparing", "dispatched", "delivered"] as const;

function indexOf(list: readonly string[], value: string): number {
  return list.indexOf(value);
}

export function canCancelVisit(status: string): boolean {
  return status === "requested" || status === "scheduled";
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

export type Role = "client" | "technician" | "supervisor";

/** Quién puede pedir esa transición. La máquina de estados se valida aparte. */
export function roleAllowsTransition(role: Role, from: string, to: string, kind: "visit" | "supply"): boolean {
  if (role === "supervisor") return true;
  if (role === "client") return to === "cancelled";
  if (role === "technician" && kind === "visit") {
    return to !== "cancelled" && to !== "scheduled" && from !== "requested";
  }
  return false;
}
