import { createElement, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { apiUrl } from "./api";

type Props = {
  siteKey: string;
  action: "login" | "signup" | "reset";
  resetKey: number;
  onToken: (token: string) => void;
};

function widgetUrl(siteKey: string, action: string, resetKey: number): string {
  const base = apiUrl() || (typeof window !== "undefined" ? window.location.origin : "");
  const appearance = action === "login" ? "interaction-only" : "always";
  const params = new URLSearchParams({ sitekey: siteKey, action, appearance, r: String(resetKey) });
  return `${base}/turnstile.html?${params.toString()}`;
}

function readMessage(raw: unknown): { kind: "token"; token: string } | { kind: "ui"; visible: boolean } | null {
  if (typeof raw !== "string") return null;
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
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      const msg = readMessage(event.data);
      if (!msg) return;
      if (msg.kind === "token") onToken(msg.token);
      else setInteractive(msg.visible);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [uri, onToken]);

  if (!siteKey) return null;

  const showBox = action !== "login" || interactive;

  return (
    <View style={[styles.wrap, !showBox && styles.hidden]}>
      {createElement("iframe", {
        title: "Verificación anti-bots",
        src: uri,
        style: { width: "100%", height: showBox ? 78 : 0, border: "0", background: "transparent" },
      })}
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
  wrap: { width: "100%", height: 78, alignItems: "center", justifyContent: "center" },
  hidden: { height: 0, overflow: "hidden" },
});
