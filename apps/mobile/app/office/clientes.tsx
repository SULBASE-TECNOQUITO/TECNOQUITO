import { useEffect, useState } from "react";
import { loadList, type Row } from "../../src/api";
import { readToken } from "../../src/session";
import { Line, Note, Screen } from "../../src/ui";

export default function Clientes() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      setRows((await loadList(token, "/v1/companies")).items);
    })();
  }, []);
  return (
    <Screen title="Clientes">
      {rows.map((row) => (
        <Line key={String(row.id)} text={String(row.name)} />
      ))}
      {rows.length === 0 ? <Note text="Aún no hay empresas." /> : null}
    </Screen>
  );
}
