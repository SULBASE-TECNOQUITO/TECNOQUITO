import { describe, expect, it } from "vitest";
import { mergeWordPromptLocal, parseAiJson, suggestReport } from "../src/domain/report";

describe("word + prompt merge", () => {
  it("junta prompt, texto del Word y datos de visita", () => {
    const out = mergeWordPromptLocal({
      prompt: "Completa el informe formal sin referencias.",
      wordText: "Plantilla: Cliente ____ Equipo ____",
      facts: {
        company: "TechSolutions",
        location: "Matriz",
        address: "Av. 1",
        equipment: "HP M608",
        serial: "CNB",
        ticket: "TQ-1",
        date: "8 de diciembre de 2026",
        technician: "Ana",
        type: "corrective",
        symptom: "Error 50.2",
        parts: "Kit Fusor",
        counterBn: "100",
        counterColor: "20",
        tasks: ["Cambio fusor"],
        notes: "OK",
        signer: "Sarah",
        signerTitle: "Gerente",
      },
    });
    expect(out.symptom).toContain("50.2");
    expect(out.rendered).toContain("TechSolutions");
    expect(out.rendered).toContain("INFORME TÉCNICO DE SERVICIO");
    expect(out.rendered).toContain("Cambio fusor");
  });

  it("parsea JSON de la IA", () => {
    const parsed = parseAiJson('{"tasks":["A"],"technicalNotes":"Nota","symptom":"X","rendered":"Informe"}');
    expect(parsed?.tasks).toEqual(["A"]);
    expect(parsed?.rendered).toBe("Informe");
  });

  it("suggestReport sigue disponible", () => {
    const suggestion = suggestReport({
      type: "corrective",
      notes: "Error 50.2 Fusor",
      parts: ["Kit Fusor (RM2-6308)"],
      equipment: "HP LaserJet",
      checklist: ["Diagnóstico"],
    });
    expect(suggestion.symptom).toContain("50.2");
  });
});
