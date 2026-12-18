import assert from "node:assert/strict";
import test from "node:test";
import { createInventoryScanGate, createStableInventoryScan } from "./inventory-scan-gate.ts";

test("una etiqueta visible cuenta una vez aunque se intercale otra", () => {
  const scan = createInventoryScanGate(true);
  assert.equal(scan("A", 0), true);
  assert.equal(scan("B", 200), true);
  assert.equal(scan(" A ", 500), false);
  assert.equal(scan("A", 1000), false);
  assert.equal(scan("A", 1899), false);
  assert.equal(scan("A", 2799), true);
});

test("la cámara ignora lecturas aisladas y confirma valor y formato estables", () => {
  const scan = createStableInventoryScan(true);
  assert.equal(scan("1234567824", "itf14", 0), false);
  assert.equal(scan("1234567827", "itf14", 100), false);
  assert.equal(scan("1234567890", "code128", 200), false);
  assert.equal(scan("1234567890", "itf14", 250), false);
  assert.equal(scan("1234567890", "code128", 300), false);
  assert.equal(scan("1234567890", "code128", 400), false);
  assert.equal(scan("1234567890", "code128", 500), true);
  assert.equal(scan("1234567890", "code128", 800), false);
  assert.equal(scan("1234567890", "code128", 1800), false);
  assert.equal(scan("1234567890", "code128", 1900), false);
  assert.equal(scan("1234567890", "code128", 2000), true);
});

test("la lectura por serie se registra una vez por sesión", () => {
  const scan = createInventoryScanGate(false);
  assert.equal(scan(" ", 0), false);
  assert.equal(scan("A", 10), true);
  assert.equal(scan("B", 100), true);
  assert.equal(scan("A", 5000), false);
  assert.equal(createInventoryScanGate(false)("A", 5000), true);
});
