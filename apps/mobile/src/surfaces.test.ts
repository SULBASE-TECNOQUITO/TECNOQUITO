import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".expo") continue;
    if (entry.isDirectory()) out.push(...(await files(full)));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("las tres superficies existen y ninguna importa Supabase", async () => {
  for (const relative of [
    "app/client/index.tsx",
    "app/client/equipos/index.tsx",
    "app/client/servicios.tsx",
    "app/client/catalogo/index.tsx",
    "app/client/catalogo/[id].tsx",
    "app/tech/index.tsx",
    "app/tech/tickets.tsx",
    "app/tech/historial.tsx",
    "app/office/index.tsx",
    "app/office/clientes/index.tsx",
    "app/office/clientes/[id]/index.tsx",
    "app/office/clientes/[id]/sede/[locationId].tsx",
    "app/office/catalogo/index.tsx",
    "app/office/catalogo/nuevo.tsx",
    "app/office/rutas.tsx",
    "app/office/sede.tsx",
  ]) {
    await readFile(path.join(root, relative), "utf8");
  }
  const sources = await files(root);
  for (const file of sources) {
    if (file.endsWith(".test.ts")) continue;
    const text = await readFile(file, "utf8");
    assert.equal(text.toLowerCase().includes("supabase"), false, file);
  }
});
