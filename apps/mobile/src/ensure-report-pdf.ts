import {
  attachReportPdf,
  fetchMediaBlob,
  loadTicketReport,
  mediaObjectUrl,
  uploadReportAsset,
} from "./api";
import { buildServiceSheetPdf } from "./service-sheet-pdf";

async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Genera PDF ligero (jsPDF) para un informe ya enviado y lo guarda en R2. */
export async function ensureReportPdf(token: string, ticketId: string): Promise<string> {
  const data = await loadTicketReport(token, ticketId);
  if (!data.report || data.report.status !== "submitted") {
    throw new Error("El informe aún no está enviado");
  }
  if (data.report.output_docx_key?.endsWith(".pdf")) {
    return data.report.output_docx_key;
  }

  let techSignatureUrl: string | null = null;
  if (data.report.tech_signature_key) {
    techSignatureUrl = mediaObjectUrl(data.report.tech_signature_key);
  }

  let clientSignatureUrl: string | null = null;
  if (data.report.signature_key) {
    try {
      const blob = await fetchMediaBlob(token, data.report.signature_key);
      clientSignatureUrl = await blobToDataUrl(blob);
    } catch {
      clientSignatureUrl = null;
    }
  }

  const arrivedFromEvent = data.events?.find((ev) => ev.status === "on_site")?.at || null;
  const report = {
    ...data.report,
    arrived_at: data.report.arrived_at || arrivedFromEvent,
  };

  const pdfBlob = await buildServiceSheetPdf({
    ticket: data.ticket,
    report,
    logoUrl: "/logo-tecnoquito.png",
    techSignatureUrl,
    clientSignatureUrl,
  });
  const key = await uploadReportAsset(token, ticketId, "pdf", pdfBlob, "application/pdf");
  await attachReportPdf(token, ticketId, key);
  return key;
}
