import { useState } from "react";
import { clusterRoutes, publishRoute } from "../../src/api";
import { readToken } from "../../src/session";
import { Button, Note, Screen } from "../../src/ui";

export default function Rutas() {
  const [message, setMessage] = useState("");

  async function publish() {
    const token = await readToken();
    if (!token) return;
    try {
      const clustered = await clusterRoutes(token);
      const date = new Date().toISOString().slice(0, 10);
      const result = await publishRoute(token, date, clustered.groups);
      setMessage(`${result.date} · ${result.status} · ${clustered.groups.length} grupos`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo publicar");
    }
  }

  return (
    <Screen title="Rutas">
      <Note text="Agrupa las visitas pedidas y publica el plan del día." />
      <Button label="Agrupar y publicar" onPress={() => void publish()} />
      {message ? <Note text={message} /> : null}
    </Screen>
  );
}
