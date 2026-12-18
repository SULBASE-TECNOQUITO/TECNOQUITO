import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { authHeaders, mediaObjectUrl } from "./api";
import { readToken } from "./session";

export async function openCheckoutDocument(key: string) {
  const token = await readToken();
  if (!token) throw new Error("Sesión no válida");
  const response = await fetch(mediaObjectUrl(key), { headers: authHeaders(token) });
  if (!response.ok) throw new Error("No se pudo abrir el PDF.");
  if (Platform.OS === "web") {
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const download = document.createElement("a");
    download.href = url;
    download.download = "documento-egreso.pdf";
    document.body.appendChild(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return;
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const file = new File(Paths.cache, `documento-egreso-${randomUUID()}.pdf`);
  file.create();
  file.write(bytes);
  await file.preview({ mimeType: "application/pdf" });
}
