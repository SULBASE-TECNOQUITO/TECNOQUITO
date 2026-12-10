import { useEffect, useState, type ReactNode } from "react";
import { Text, StyleSheet } from "react-native";
import { router } from "expo-router";
import { loadTickets, type Ticket } from "./api";
import { EmptyBanner, Screen, TicketCard } from "./chrome";
import { readToken } from "./session";
import { stitch, type } from "./theme";

export function TicketList({
  title,
  note,
  base,
  filter,
  empty,
  footer,
}: {
  title: string;
  note: string;
  base: "/tech/ticket" | "/office/ticket";
  filter: (ticket: Ticket) => boolean;
  empty: string;
  footer?: ReactNode;
}) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      try {
        setTickets((await loadTickets(token)).tickets.filter(filter));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error");
      }
    })();
  }, []);

  return (
    <Screen>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>{note}</Text>
      {error ? <Text style={styles.sub}>{error}</Text> : null}
      {tickets.length === 0 && !error ? <EmptyBanner message={empty} /> : null}
      {tickets.map((ticket) => (
        <TicketCard key={ticket.id} ticket={ticket} onPress={() => router.push(`${base}/${ticket.id}`)} />
      ))}
      {footer}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headlineLg, color: stitch.onSurface },
  sub: { ...type.bodyMd, color: stitch.secondary, marginTop: -8 },
});
