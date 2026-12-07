import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { loadTickets, transitionTicket, type Ticket } from "../../../src/api";
import { readToken } from "../../../src/session";
import { Button, Note, Screen } from "../../../src/ui";

export default function ClientTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      const found = (await loadTickets(token)).tickets.find((row) => row.id === id) ?? null;
      setTicket(found);
    })();
  }, [id]);

  async function cancel() {
    const token = await readToken();
    if (!token || !ticket) return;
    try {
      await transitionTicket(token, ticket.id, "cancelled");
      setMessage("Cancelado");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo cancelar");
    }
  }

  return (
    <Screen title={ticket?.number ?? "Ticket"}>
      <Note text={ticket?.visit_status ?? ticket?.supply_status ?? ""} />
      <Button label="Cancelar" onPress={() => void cancel()} />
      {message ? <Note text={message} /> : null}
    </Screen>
  );
}
