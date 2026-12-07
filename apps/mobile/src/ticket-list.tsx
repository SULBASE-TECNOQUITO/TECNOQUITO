import { useEffect, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { loadTickets, type Ticket } from "./api";
import { readToken } from "./session";
import { Line, Note, Screen } from "./ui";

export function TicketList({
  title,
  note,
  base,
  filter,
  footer,
}: {
  title: string;
  note: string;
  base: "/tech/ticket" | "/office/ticket";
  filter: (ticket: Ticket) => boolean;
  footer?: ReactNode;
}) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      try {
        const rows = (await loadTickets(token)).tickets.filter(filter);
        setTickets(rows);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error");
      }
    })();
  }, []);

  return (
    <Screen title={title}>
      <Note text={note} />
      {error ? <Note text={error} /> : null}
      {tickets.map((ticket) => (
        <Line
          key={ticket.id}
          text={`${ticket.number} · ${ticket.visit_status ?? ticket.supply_status ?? ticket.type}`}
          onPress={() => router.push(`${base}/${ticket.id}`)}
        />
      ))}
      {tickets.length === 0 && !error ? <Note text="Nada en esta lista." /> : null}
      {footer}
    </Screen>
  );
}
