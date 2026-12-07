import { useEffect, useState } from "react";
import { loadModels, type Row } from "../../src/api";
import { readToken } from "../../src/session";
import { Line, Note, Screen } from "../../src/ui";

export default function Catalogo() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    void (async () => {
      const token = await readToken();
      if (!token) return;
      setRows((await loadModels(token)).models);
    })();
  }, []);
  return (
    <Screen title="Catálogo">
      {rows.map((row) => (
        <Line key={String(row.id)} text={`${String(row.name)} · ${String(row.ppm)} ppm`} />
      ))}
      {rows.length === 0 ? <Note text="El catálogo se carga al abrirlo." /> : null}
    </Screen>
  );
}
