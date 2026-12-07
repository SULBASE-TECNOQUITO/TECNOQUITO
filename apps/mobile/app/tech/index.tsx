import { TicketList } from "../../src/ticket-list";

const open = new Set(["scheduled", "en_route", "on_site"]);

export default function TechHome() {
  return (
    <TicketList
      title="Técnico"
      note="Visitas confirmadas y asignadas a ti."
      base="/tech/ticket"
      filter={(ticket) => open.has(ticket.visit_status ?? "")}
    />
  );
}
