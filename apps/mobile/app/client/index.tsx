import { useEffect, useState } from "react";
import { router } from "expo-router";
import { loadTickets, type Ticket } from "../../src/api";
import { readToken } from "../../src/session";
import { Line, Note, Screen } from "../../src/ui";

export default function ClientHome() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      try {
        setTickets((await loadTickets(token)).tickets);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error");
      }
    })();
  }, []);

  return (
    <Screen title="Cliente">
      <Note text="Visitas e insumos de tu empresa." />
      {error ? <Note text={error} /> : null}
      {tickets.map((ticket) => (
        <Line
          key={ticket.id}
          text={`${ticket.number} · ${ticket.visit_status ?? ticket.supply_status ?? ticket.type}`}
          onPress={() => router.push(`/client/ticket/${ticket.id}`)}
        />
      ))}
      {tickets.length === 0 && !error ? <Note text="Todavía no hay solicitudes." /> : null}
    </Screen>
  );
}
