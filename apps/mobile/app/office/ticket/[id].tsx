import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { loadTickets, transitionTicket, type Ticket } from "../../../src/api";
import { readToken } from "../../../src/session";
import { Button, Note, Screen } from "../../../src/ui";

export default function OfficeTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      setTicket((await loadTickets(token)).tickets.find((row) => row.id === id) ?? null);
    })();
  }, [id]);

  async function schedule() {
    const token = await readToken();
    if (!token || !ticket) return;
    try {
      await transitionTicket(token, ticket.id, "scheduled");
      setMessage("Agendado");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo agendar");
    }
  }

  return (
    <Screen title={ticket?.number ?? "Ticket"}>
      <Note text={`${ticket?.type ?? ""} · ${ticket?.visit_status ?? ticket?.supply_status ?? ""}`} />
      {ticket?.visit_status === "requested" ? <Button label="Agendar" onPress={() => void schedule()} /> : null}
      {message ? <Note text={message} /> : null}
    </Screen>
  );
}
