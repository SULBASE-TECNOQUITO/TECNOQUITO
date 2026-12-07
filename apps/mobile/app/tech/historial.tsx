import { TicketList } from "../../src/ticket-list";

export default function Historial() {
  return (
    <TicketList
      title="Historial"
      note="Visitas ya cerradas."
      base="/tech/ticket"
      filter={(ticket) => ticket.visit_status === "completed" || ticket.visit_status === "cancelled"}
    />
  );
}
