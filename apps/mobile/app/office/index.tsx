import { router } from "expo-router";
import { TicketList } from "../../src/ticket-list";
import { Button } from "../../src/ui";

export default function OfficeHome() {
  return (
    <TicketList
      title="Oficina"
      note="Todos los tickets. Agenda y publica la ruta del día."
      base="/office/ticket"
      filter={() => true}
      footer={<Button label="Armar ruta" onPress={() => router.push("/office/rutas")} />}
    />
  );
}
