import { useEffect, useState } from "react";
import { loadList, type Row } from "../../src/api";
import { readToken } from "../../src/session";
import { Line, Note, Screen } from "../../src/ui";

export default function Equipos() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      setRows((await loadList(token, "/v1/equipment")).items);
    })();
  }, []);
  return (
    <Screen title="Equipos">
      {rows.map((row) => (
        <Line key={String(row.id)} text={`${String(row.serial)} · ${String(row.status)}`} />
      ))}
      {rows.length === 0 ? <Note text="No hay equipos en tu empresa." /> : null}
    </Screen>
  );
}
