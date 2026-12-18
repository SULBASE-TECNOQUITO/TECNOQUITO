import { fromByteArray } from "base64-js";
import { randomUUID } from "expo-crypto";
import {
  apiUrl,
  attachReportPdf,
  authHeaders,
  loadTicketReport,
  mediaObjectUrl,
  uploadReportAsset,
} from "./api";
import { buildServiceSheetPdf } from "./service-sheet-pdf";

async function signatureDataUrl(token: string, key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  const result = await fetch(mediaObjectUrl(key), { headers: authHeaders(token) });
  if (result.status === 404) return null;
  if (!result.ok) throw new Error("No se pudo recuperar una firma del informe");
  const bytes = new Uint8Array(await result.arrayBuffer());
  const contentType = result.headers.get("content-type") ?? "image/png";
  return `data:${contentType};base64,${fromByteArray(bytes)}`;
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

  const [techSignatureUrl, clientSignatureUrl] = await Promise.all([
    signatureDataUrl(token, data.report.tech_signature_key),
    signatureDataUrl(token, data.report.signature_key),
  ]);

  const arrivedFromEvent = data.events?.find((ev) => ev.status === "on_site")?.at || null;
  const report = {
    ...data.report,
    arrived_at: data.report.arrived_at || arrivedFromEvent,
  };

  const pdf = await buildServiceSheetPdf({
    ticket: data.ticket,
    report,
    logoUrl: `${apiUrl()}/logo-tecnoquito.png`,
    techSignatureUrl,
    clientSignatureUrl,
  });
  const key = await uploadReportAsset(token, ticketId, "pdf", pdf, "application/pdf", randomUUID());
  await attachReportPdf(token, ticketId, key);
  return key;
}
