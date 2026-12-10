import { jsPDF } from "jspdf";
import { SERVICE_CHECKLIST } from "./service-sheet";
import type { Ticket, VisitReport } from "./api";

/** Márgenes de la hoja física (~16 mm / 1.6 cm). */
const M = 16;
const PAGE_W = 210;
const PAGE_H = 297;
const CONTENT_W = PAGE_W - M * 2;

function parseObject(raw?: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* ignore */
  }
  return {};
}

function timeOnly(raw?: string | null) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function dateOnly(raw?: string | null) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric" });
}

async function toDataUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function imageFormat(dataUrl: string): "PNG" | "JPEG" {
  if (dataUrl.includes("image/jpeg") || dataUrl.includes("image/jpg")) return "JPEG";
  return "PNG";
}

function wrapLines(doc: jsPDF, text: string, maxWidth: number): string[] {
  const clean = (text || "—").replace(/\r\n/g, "\n");
  const out: string[] = [];
  for (const paragraph of clean.split("\n")) {
    const lines = doc.splitTextToSize(paragraph || " ", maxWidth) as string[];
    out.push(...lines);
  }
  return out.length ? out : ["—"];
}

/**
 * Genera el informe A4 dibujando texto/líneas con jsPDF (ligero).
 * No usa html2canvas, Puppeteer ni conversión HTML→PDF.
 */
export async function buildServiceSheetPdf(input: {
  ticket: Ticket;
  report: VisitReport;
  logoUrl?: string | null;
  techSignatureUrl?: string | null;
  clientSignatureUrl?: string | null;
}): Promise<Blob> {
  const [logoDataUrl, techSig, clientSig] = await Promise.all([
    toDataUrl(input.logoUrl || "/logo-tecnoquito.png"),
    toDataUrl(input.techSignatureUrl),
    toDataUrl(input.clientSignatureUrl),
  ]);

  const checklist = parseObject(input.report.checklist_json);
  const toner = parseObject(input.report.toner_levels_json);
  const payment =
    input.report.payment_method === "Otro" && input.report.payment_other
      ? `Otro: ${input.report.payment_other}`
      : input.report.payment_method || "—";

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  doc.setDrawColor(17, 17, 17);
  doc.setTextColor(17, 17, 17);
  doc.setLineWidth(0.35);

  let y = M;

  // —— Encabezado / logo ——
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, imageFormat(logoDataUrl), PAGE_W / 2 - 28, y, 56, 12);
      y += 13;
    } catch {
      /* logo opcional */
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(183, 0, 12);
  doc.text("COPIADORAS & IMPRESORAS", PAGE_W / 2, y, { align: "center" });
  y += 5;
  doc.setTextColor(17, 17, 17);
  doc.setFontSize(11);
  doc.text(`INFORME TÉCNICO DE SERVICIO Nº ${input.ticket.number || "—"}`, PAGE_W / 2, y, {
    align: "center",
  });
  y += 5;

  // —— Tabla cliente / equipo ——
  const rowH = 11;
  const col1 = CONTENT_W * 0.46;
  const col2 = CONTENT_W * 0.27;
  const col3 = CONTENT_W * 0.27;
  const x0 = M;

  const drawCell = (x: number, cy: number, w: number, h: number, label: string, value: string) => {
    doc.rect(x, cy, w, h);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.text(label, x + 1.5, cy + 3.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const lines = wrapLines(doc, value, w - 3);
    doc.text(lines.slice(0, 2), x + 1.5, cy + 6.8);
  };

  drawCell(x0, y, col1, rowH, "CLIENTE / EMPRESA", input.ticket.company_name || "—");
  drawCell(
    x0 + col1,
    y,
    col2,
    rowH,
    "FECHA",
    dateOnly(input.report.left_at || input.report.updated_at || input.report.arrived_at),
  );
  drawCell(x0 + col1 + col2, y, col3, rowH, "HORA DE LLEGADA", timeOnly(input.report.arrived_at));
  y += rowH;

  drawCell(x0, y, col1, rowH, "MODELO", input.ticket.equipment_name || "—");
  drawCell(x0 + col1, y, col2, rowH, "SERIE DEL EQUIPO", input.ticket.equipment_serial || "—");
  drawCell(x0 + col1 + col2, y, col3, rowH, "HORA DE SALIDA", timeOnly(input.report.left_at));
  y += rowH;

  const sede = [input.ticket.location_label, input.ticket.address].filter(Boolean).join(" — ") || "—";
  drawCell(x0, y, col1, rowH, "SEDE / DIRECCIÓN", sede);
  drawCell(
    x0 + col1,
    y,
    col2,
    rowH,
    "CONTADOR COLOR",
    input.report.counter_color != null ? String(input.report.counter_color) : "—",
  );
  drawCell(
    x0 + col1 + col2,
    y,
    col3,
    rowH,
    "CONTADOR B/N",
    input.report.counter_bn != null ? String(input.report.counter_bn) : "—",
  );
  y += rowH + 3;

  const section = (title: string, body: string, minH = 14) => {
    const pad = 2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const lines = wrapLines(doc, body, CONTENT_W - pad * 2);
    const bodyH = Math.max(minH, lines.length * 3.6 + 4);
    const titleH = 6;
    const total = titleH + bodyH;
    if (y + total > PAGE_H - M) {
      doc.addPage();
      y = M;
    }
    doc.rect(x0, y, CONTENT_W, total);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(title, x0 + pad, y + 4.2);
    doc.line(x0, y + titleH, x0 + CONTENT_W, y + titleH);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(lines, x0 + pad, y + titleH + 4);
    y += total + 2.5;
  };

  section("1. FALLA REPORTADA", input.report.symptom || "—", 12);

  // —— Checklist ——
  const tonerLabels = ["BK", "CYAN", "MAGENTA", "AMARILLO"] as const;
  const tonerKeys = ["BK", "C", "M", "Y"] as const;
  const actW = CONTENT_W * 0.58;
  const chkW = CONTENT_W * 0.16;
  const tonW = CONTENT_W * 0.26;
  const headH = 6.5;
  const itemH = 5.8;
  const checkH = headH + SERVICE_CHECKLIST.length * itemH;
  if (y + checkH > PAGE_H - M) {
    doc.addPage();
    y = M;
  }
  doc.rect(x0, y, CONTENT_W, checkH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text("2. CHECK LIST DE MANTENIMIENTO — ACTIVIDAD", x0 + 1.5, y + 4.2);
  doc.text("REALIZADO", x0 + actW + chkW / 2, y + 4.2, { align: "center" });
  doc.text("NIVEL DE TÓNER", x0 + actW + chkW + tonW / 2, y + 4.2, { align: "center" });
  doc.line(x0, y + headH, x0 + CONTENT_W, y + headH);
  doc.line(x0 + actW, y, x0 + actW, y + checkH);
  doc.line(x0 + actW + chkW, y, x0 + actW + chkW, y + checkH);

  SERVICE_CHECKLIST.forEach((item, index) => {
    const cy = y + headH + index * itemH;
    if (index > 0) doc.line(x0, cy, x0 + CONTENT_W, cy);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(item, x0 + 1.5, cy + 4);
    const done = Boolean(checklist[item]);
    doc.setFont("helvetica", "bold");
    doc.text(done ? "SI" : "NO", x0 + actW + chkW / 2, cy + 4, { align: "center" });
    doc.setFont("helvetica", "normal");
    let tonerText = "";
    if (index < 4) tonerText = `${tonerLabels[index]}: ${String(toner[tonerKeys[index]] || "—")}`;
    else if (index === 4) tonerText = `TIPO: ${input.report.toner_type || "—"}`;
    if (tonerText) doc.text(tonerText, x0 + actW + chkW + 1.5, cy + 4);
  });
  y += checkH + 2.5;

  const work =
    [input.report.parts, input.report.technical_notes].filter(Boolean).join("\n") || "—";
  section("3. DETALLE DE TRABAJO REALIZADO (CAMBIO DE REPUESTOS)", work, 14);
  section("4. REPUESTOS DESGASTADOS O PRÓXIMOS A CAMBIO", input.report.worn_parts || "—", 12);
  section("5. OBSERVACIONES", input.report.observations || "—", 12);
  section("6. RESULTADO", input.report.result || "—", 10);

  // —— Firmas ——
  const signH = 32;
  if (y + signH + 18 > PAGE_H - M) {
    doc.addPage();
    y = M;
  }
  const half = CONTENT_W / 2;
  doc.rect(x0, y, half, signH);
  doc.rect(x0 + half, y, half, signH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text("TÉCNICO RESPONSABLE", x0 + half / 2, y + 4, { align: "center" });
  doc.text("PERSONA QUE RECIBE EL REPORTE", x0 + half + half / 2, y + 4, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`Nombre: ${input.ticket.technician_name || "—"}`, x0 + 2, y + 9);
  doc.text(`Nombre: ${input.report.signer_name || "—"}`, x0 + half + 2, y + 9);
  doc.text(`Firma:`, x0 + 2, y + 13.5);
  doc.text(`Cargo: ${input.report.signer_title || "—"}`, x0 + half + 2, y + 13);
  doc.text(`Firma:`, x0 + half + 2, y + 17);

  if (techSig) {
    try {
      doc.addImage(techSig, imageFormat(techSig), x0 + 8, y + 15, 40, 14);
    } catch {
      /* ignore */
    }
  }
  if (clientSig) {
    try {
      doc.addImage(clientSig, imageFormat(clientSig), x0 + half + 8, y + 18, 40, 12);
    } catch {
      /* ignore */
    }
  }
  y += signH + 3;

  // —— Forma de pago ——
  const payW = CONTENT_W * 0.42;
  const payH = 12;
  const payX = PAGE_W - M - payW;
  doc.rect(payX, y, payW, payH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text("FORMA DE PAGO", payX + payW / 2, y + 4, { align: "center" });
  doc.setFontSize(9);
  doc.text(payment, payX + payW / 2, y + 9, { align: "center" });

  return doc.output("blob");
}
