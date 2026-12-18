import { useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { requestReportPdfUrl } from "./api";
import { PrimaryButton } from "./chrome";
import { readToken } from "./session";
import { stitch, type } from "./theme";

export function OpenReportPdfButton({ ticketId }: { ticketId: string }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setOpening(true);
    setError("");
    try {
      const token = await readToken();
      if (!token) throw new Error("Inicia sesión para abrir el PDF");
      const { url } = await requestReportPdfUrl(token, ticketId);
      if (Platform.OS === "web") window.location.assign(url);
      else await Linking.openURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir el PDF");
    } finally {
      setOpening(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <PrimaryButton title={opening ? "Abriendo PDF…" : "Abrir PDF"} disabled={opening} onPress={open} />
      {error ? <Text accessibilityRole="alert" style={{ ...type.bodyMd, color: stitch.error }}>{error}</Text> : null}
    </View>
  );
}
