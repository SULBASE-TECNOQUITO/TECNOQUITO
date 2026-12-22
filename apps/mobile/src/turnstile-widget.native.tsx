import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { apiUrl } from "./api";

type Props = {
  siteKey: string;
  action: "login" | "signup" | "reset";
  resetKey: number;
  onToken: (token: string) => void;
};

function widgetUrl(siteKey: string, action: string, resetKey: number): string {
  const base = apiUrl();
  const params = new URLSearchParams({ sitekey: siteKey, action, r: String(resetKey) });
  return `${base}/turnstile.html?${params.toString()}`;
}

function readToken(raw: string): string | null {
  try {
    const data = JSON.parse(raw) as { type?: string; token?: string };
    if (data.type !== "tq-turnstile") return null;
    return data.token || "";
  } catch {
    return null;
  }
}

export function TurnstileWidget({ siteKey, action, resetKey, onToken }: Props) {
  const uri = useMemo(() => widgetUrl(siteKey, action, resetKey), [siteKey, action, resetKey]);

  useEffect(() => {
    onToken("");
  }, [uri, onToken]);

  if (!siteKey || !apiUrl()) return null;

  return (
    <View style={styles.wrap}>
      <WebView
        source={{ uri }}
        style={styles.native}
        onMessage={(event) => {
          const token = readToken(event.nativeEvent.data);
          if (token !== null) onToken(token);
        }}
        scrollEnabled={false}
        originWhitelist={["*"]}
      />
    </View>
  );
}

export function useTurnstileSiteKey(): string {
  const [siteKey, setSiteKey] = useState("");
  useEffect(() => {
    const base = apiUrl();
    if (!base) return;
    void fetch(`${base}/v1/auth/providers`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { turnstileSiteKey?: string | null } | null) => {
        setSiteKey((data?.turnstileSiteKey || "").trim());
      })
      .catch(() => setSiteKey(""));
  }, []);
  return siteKey;
}

const styles = StyleSheet.create({
  wrap: { width: "100%", height: 78 },
  native: { width: "100%", height: 78, backgroundColor: "transparent" },
});
