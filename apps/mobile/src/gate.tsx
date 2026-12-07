import { useEffect, useState, type ReactNode } from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { homeFor, loadSession } from "./api";
import { clearToken, readToken } from "./session";

export function RoleGate({ allow, children }: { allow: string; children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) {
        router.replace("/");
        return;
      }
      try {
        const session = await loadSession(token);
        if (session.role !== allow) {
          router.replace(homeFor(session.role) as "/");
          return;
        }
        setReady(true);
      } catch {
        await clearToken();
        router.replace("/");
      }
    })();
  }, [allow]);

  if (!ready) return <Text style={{ padding: 24 }}>Cargando…</Text>;
  return <>{children}</>;
}
