import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { loadTickets, transitionTicket, type Ticket } from "../../../src/api";
import { readToken } from "../../../src/session";
import { Button, Note, Screen } from "../../../src/ui";

const next: Record<string, string> = { scheduled: "en_route", en_route: "on_site", on_site: "completed" };

export default function TechTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [message, setMessage] = useState("");

  async function reload() {
    const token = await readToken();
    if (!token) return;
    setTicket((await loadTickets(token)).tickets.find((row) => row.id === id) ?? null);
  }

  useEffect(() => {
    void reload();
  }, [id]);

  async function advance() {
    const token = await readToken();
    const to = next[ticket?.visit_status ?? ""];
    if (!token || !ticket || !to) return;
    try {
      await transitionTicket(token, ticket.id, to);
      setMessage(to);
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo avanzar");
    }
  }

  const to = next[ticket?.visit_status ?? ""];
  return (
    <Screen title={ticket?.number ?? "Visita"}>
      <Note text={ticket?.visit_status ?? ""} />
      {to ? <Button label={`Pasar a ${to}`} onPress={() => void advance()} /> : null}
      {message ? <Note text={message} /> : null}
    </Screen>
  );
}
