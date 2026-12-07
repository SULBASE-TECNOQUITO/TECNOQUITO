import { useEffect, useState } from "react";
import { createTicket, loadList, type Row } from "../../src/api";
import { readToken } from "../../src/session";
import { Button, Line, Note, Screen } from "../../src/ui";

export default function Servicios() {
  const [locations, setLocations] = useState<Row[]>([]);
  const [equipment, setEquipment] = useState<Row[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      setLocations((await loadList(token, "/v1/locations")).items);
      setEquipment((await loadList(token, "/v1/equipment")).items);
    })();
  }, []);

  async function ask(type: "corrective" | "supplies") {
    const token = await readToken();
    const place = locations[0];
    const unit = equipment[0];
    if (!token || !place || !unit) {
      setMessage("Necesitas una ubicación y un equipo.");
      return;
    }
    const created = await createTicket(token, {
      companyId: String(place.company_id),
      locationId: String(place.id),
      equipmentId: String(unit.id),
      type,
    });
    setMessage(`Pedido ${created.number}`);
  }

  return (
    <Screen title="Servicios">
      <Note text="Pide una visita o insumos con tu primera ubicación y tu primer equipo." />
      {locations.map((row) => (
        <Line key={String(row.id)} text={`${String(row.label)} · ${String(row.address)}`} />
      ))}
      <Button label="Pedir visita" onPress={() => void ask("corrective")} />
      <Button label="Pedir insumos" onPress={() => void ask("supplies")} />
      {message ? <Note text={message} /> : null}
    </Screen>
  );
}
