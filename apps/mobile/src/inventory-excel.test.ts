import assert from "node:assert/strict";
import test from "node:test";
import {
  formatFeaturesShort,
  matchCatalogModel,
  normalizeModelKey,
  parsePackingListMatrix,
} from "./inventory-excel.ts";

test("detecta fila de encabezados aunque haya títulos arriba y normaliza campos", () => {
  const matrix = [
    ["PACKING LIST"],
    ["12/1/2026"],
    [],
    ["#", "Make", "Model", " Serial Number ", "Meter", "Printer", "Fax", "Scanner", "Duplex", "Finisher", "RADF", "Year", "Made In"],
    [1, "Ricoh ", "IM C 2000", "3089r400044", 43625, "X", "X", "X", "X", 0, "X", 2019, "THAILAND"],
    [2, "Ricoh ", "IM C 2500", "3099RA00408", "156,083", "X", 0, "X", "X", "X", "X", 2019, "JAPAN"],
    [3, "Ricoh ", "IM C 2500", "3099RA00408", 1000, "X", 0, "X", "X", 0, "X", 2020, "CHINA"],
  ];

  const parsed = parsePackingListMatrix(matrix);
  assert.equal(parsed.headerRowNumber, 4);
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[0], {
    rowNumber: 5,
    make: "Ricoh",
    model: "IM C 2000",
    serial: "3089R400044",
    initialMeter: 43625,
    year: 2019,
    madeIn: "THAILAND",
    features: {
      printer: true,
      fax: true,
      scanner: true,
      duplex: true,
      finisher: false,
      radf: true,
    },
    duplicateInFile: false,
  });
  assert.equal(parsed.rows[1]?.initialMeter, 156083);
  assert.equal(parsed.rows[1]?.features.fax, false);
  assert.equal(parsed.rows[1]?.features.finisher, true);
  assert.equal(parsed.rows[2]?.duplicateInFile, true);
  assert.equal(formatFeaturesShort(parsed.rows[1]!.features), "Dúplex · Finisher · RADF");
});

test("empareja modelos ignorando espacios y marca", () => {
  const catalog = [
    { id: "im-c2000", name: "Ricoh IM C2000", brand_name: "Ricoh" },
    { id: "mp-c307", name: "MP C307", brand_name: "Ricoh" },
  ];
  assert.equal(normalizeModelKey("IM C 2000", "Ricoh"), "imc2000");
  assert.equal(matchCatalogModel("IM C 2000", "Ricoh", catalog)?.id, "im-c2000");
  assert.equal(matchCatalogModel("MP C 307", "Ricoh ", catalog)?.id, "mp-c307");
  assert.equal(matchCatalogModel("IM C 9999", "Ricoh", catalog), null);
});
