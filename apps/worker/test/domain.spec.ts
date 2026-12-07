import { describe, expect, it } from "vitest";
import { suggestTechnician } from "../src/domain/assign";
import { clusterTickets } from "../src/domain/cluster";
import { canTransitionSupply, canTransitionVisit, roleAllowsTransition } from "../src/domain/ticket";

describe("máquina de estados", () => {
  it("avanza la visita de a un paso y solo cancela al inicio", () => {
    expect(canTransitionVisit("requested", "scheduled")).toBe(true);
    expect(canTransitionVisit("requested", "en_route")).toBe(false);
    expect(canTransitionVisit("scheduled", "cancelled")).toBe(true);
    expect(canTransitionVisit("en_route", "cancelled")).toBe(false);
  });

  it("avanza insumos sin saltos", () => {
    expect(canTransitionSupply("requested", "preparing")).toBe(true);
    expect(canTransitionSupply("requested", "delivered")).toBe(false);
  });

  it("limita la transición según el rol", () => {
    expect(roleAllowsTransition("client", "requested", "cancelled", "visit")).toBe(true);
    expect(roleAllowsTransition("client", "requested", "scheduled", "visit")).toBe(false);
    expect(roleAllowsTransition("technician", "scheduled", "en_route", "visit")).toBe(true);
    expect(roleAllowsTransition("technician", "requested", "scheduled", "visit")).toBe(false);
    expect(roleAllowsTransition("supervisor", "requested", "scheduled", "visit")).toBe(true);
  });
});

describe("sugerencia y agrupado", () => {
  it("elige al técnico más cercano", () => {
    const got = suggestTechnician(
      [
        { id: "lejos", specialty: "Ricoh", active: true, lastAssignedAt: null, dayLoad: 0, latitude: 0, longitude: 0 },
        { id: "cerca", specialty: "Ricoh", active: true, lastAssignedAt: null, dayLoad: 1, latitude: -0.17, longitude: -78.48 },
      ],
      { latitude: -0.18, longitude: -78.47 },
    );
    expect(got?.id).toBe("cerca");
  });

  it("no mezcla paradas a más de 5 km", () => {
    const groups = clusterTickets([
      { id: "a", lat: -0.18, lng: -78.48, urgent: false },
      { id: "b", lat: -0.1801, lng: -78.4801, urgent: true },
      { id: "c", lat: -2, lng: -79, urgent: false },
    ]);
    expect(groups.length).toBe(2);
    expect(groups[0]?.ticketIds[0]).toBe("b");
  });
});
