export const TEXT_MAX = 500;

export type VisitFacts = {
  company: string;
  location: string;
  address: string;
  equipment: string;
  serial: string;
  ticket: string;
  date: string;
  technician: string;
  type: string;
  symptom: string;
  parts: string;
  counterBn: string;
  counterColor: string;
  tasks: string[];
  notes: string;
  signer: string;
  signerTitle: string;
  arrivedAt?: string;
  leftAt?: string;
  toner?: string;
  tonerType?: string;
  wornParts?: string;
  observations?: string;
  result?: string;
  payment?: string;
};

export type AiFillResult = {
  tasks: string[];
  technicalNotes: string;
  symptom: string;
  rendered: string;
};

export function clipText(value: string | null | undefined, max = TEXT_MAX): string {
  return String(value ?? "").trim().slice(0, max);
}

/** Informe local a partir de la ficha (sin IA ni prompt). */
export function buildServiceSheetRendered(facts: VisitFacts): string {
  const checklist =
    facts.tasks.length > 0 ? facts.tasks.map((t) => `☑ ${t}`).join("\n") : "—";
  return [
    "INFORME TÉCNICO DE SERVICIO — TECNOQUITO",
    "",
    "1. Datos de la visita",
    `Cliente: ${facts.company || "—"}`,
    `Sede: ${facts.location || "—"}`,
    `Dirección: ${facts.address || "—"}`,
    `Equipo: ${facts.equipment || "—"}    N/S: ${facts.serial || "—"}`,
    `Ticket: ${facts.ticket || "—"}    Fecha: ${facts.date || "—"}`,
    `Técnico: ${facts.technician || "—"}`,
    `Hora llegada: ${facts.arrivedAt || "—"}    Hora salida: ${facts.leftAt || "—"}`,
    "",
    "2. Contadores",
    `B/N: ${facts.counterBn || "—"}    Color: ${facts.counterColor || "—"}`,
    "",
    "3. Falla reportada",
    facts.symptom || "—",
    "",
    "4. Checklist de mantenimiento",
    checklist,
    `Niveles de tóner: ${facts.toner || "—"}`,
    `Tipo de tóner: ${facts.tonerType || "—"}`,
    "",
    "5. Trabajo / repuestos usados",
    facts.parts || "—",
    `Detalle: ${facts.notes || "—"}`,
    "",
    "6. Repuestos próximos a cambio",
    facts.wornParts || "—",
    "",
    "7. Observaciones",
    facts.observations || "—",
    "",
    "8. Resultado",
    facts.result || "—",
    "",
    "9. Forma de pago",
    facts.payment || "—",
    "",
    "10. Conformidad",
    `Firma técnico responsable: ${facts.technician || "—"}`,
    `Quien recibe: ${facts.signer || "—"} (${facts.signerTitle || "—"})`,
  ].join("\n");
}

/** @deprecated kept for older callers/tests — prefer buildServiceSheetRendered */
export function mergeWordPromptLocal(input: {
  prompt: string;
  wordText: string;
  facts: VisitFacts;
}): AiFillResult {
  const symptom = clipText(input.facts.symptom) || "Servicio técnico";
  const tasks = input.facts.tasks.length > 0 ? input.facts.tasks : [];
  const technicalNotes = clipText(input.facts.notes);
  return {
    tasks,
    technicalNotes,
    symptom,
    rendered: buildServiceSheetRendered({ ...input.facts, symptom, notes: technicalNotes, tasks }),
  };
}

export function buildAiMessages(input: {
  prompt: string;
  wordText: string;
  facts: VisitFacts;
}): { role: "system" | "user"; content: string }[] {
  return [
    {
      role: "system",
      content: "Responde SOLO en español con JSON: tasks, technicalNotes, symptom, rendered.",
    },
    {
      role: "user",
      content: buildServiceSheetRendered(input.facts),
    },
  ];
}

export function parseAiJson(raw: string): AiFillResult | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as {
      tasks?: unknown;
      technicalNotes?: unknown;
      symptom?: unknown;
      rendered?: unknown;
    };
    const tasks = Array.isArray(parsed.tasks) ? parsed.tasks.map((t) => String(t).trim()).filter(Boolean) : [];
    const technicalNotes = clipText(String(parsed.technicalNotes || ""));
    const symptom = clipText(String(parsed.symptom || ""));
    const rendered = String(parsed.rendered || "").trim();
    if (!technicalNotes && !rendered && !tasks.length) return null;
    return {
      tasks,
      technicalNotes: technicalNotes || rendered.slice(0, TEXT_MAX),
      symptom: symptom || "Servicio técnico",
      rendered: rendered || technicalNotes,
    };
  } catch {
    return null;
  }
}

export function suggestReport(input: {
  type: string;
  notes?: string | null;
  parts?: string[];
  equipment?: string | null;
  checklist: string[];
}): { tasks: string[]; technicalNotes: string; symptom: string } {
  const local = mergeWordPromptLocal({
    prompt: "",
    wordText: "",
    facts: {
      company: "",
      location: "",
      address: "",
      equipment: input.equipment || "",
      serial: "",
      ticket: "",
      date: "",
      technician: "",
      type: input.type,
      symptom: input.notes || "",
      parts: (input.parts || []).join(", "),
      counterBn: "",
      counterColor: "",
      tasks: input.checklist,
      notes: "",
      signer: "",
      signerTitle: "",
    },
  });
  return {
    tasks: local.tasks,
    technicalNotes: local.technicalNotes,
    symptom: local.symptom,
  };
}

export function parseChecklist(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => String(item).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function renderTemplate(bodyMd: string, ctx: Record<string, string>): string {
  return bodyMd.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = ctx[key];
    return value == null || value === "" ? "—" : String(value);
  });
}
