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
  const appearance = action === "login" ? "interaction-only" : "always";
  const params = new URLSearchParams({ sitekey: siteKey, action, appearance, r: String(resetKey) });
  return `${base}/turnstile.html?${params.toString()}`;
}

function readMessage(raw: string): { kind: "token"; token: string } | { kind: "ui"; visible: boolean } | null {
  try {
    const data = JSON.parse(raw) as { type?: string; token?: string; visible?: boolean };
    if (data.type === "tq-turnstile") return { kind: "token", token: data.token || "" };
    if (data.type === "tq-turnstile-ui") return { kind: "ui", visible: Boolean(data.visible) };
    return null;
  } catch {
    return null;
  }
}

export function TurnstileWidget({ siteKey, action, resetKey, onToken }: Props) {
  const uri = useMemo(() => widgetUrl(siteKey, action, resetKey), [siteKey, action, resetKey]);
  const [interactive, setInteractive] = useState(false);

  useEffect(() => {
    onToken("");
    setInteractive(false);
  }, [uri, onToken]);

  if (!siteKey || !apiUrl()) return null;

  const showBox = action !== "login" || interactive;

  return (
    <View style={[styles.wrap, !showBox && styles.hidden]}>
      <WebView
        source={{ uri }}
        style={[styles.native, !showBox && styles.hidden]}
        onMessage={(event) => {
          const msg = readMessage(event.nativeEvent.data);
          if (!msg) return;
          if (msg.kind === "token") onToken(msg.token);
          else setInteractive(msg.visible);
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
  hidden: { height: 0, overflow: "hidden" },
});
