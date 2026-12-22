import assert from "node:assert/strict";
import test from "node:test";
import { authHeaders, homeFor, surfaceFor } from "./api.ts";

test("el cliente nativo manda el token como Bearer", () => {
  const headers = authHeaders("abc", true) as Record<string, string>;
  assert.equal(headers.authorization, "Bearer abc");
  assert.equal(headers["content-type"], "application/json");
});

test("cada rol tiene su superficie", () => {
  assert.equal(surfaceFor("client"), "Cliente");
  assert.equal(surfaceFor("technician"), "Técnico");
  assert.equal(surfaceFor("admin"), "Administrador");
  assert.equal(surfaceFor("supervisor"), "Superadmin");
  assert.equal(homeFor("client"), "/client");
  assert.equal(homeFor("technician"), "/tech");
  assert.equal(homeFor("admin"), "/office");
  assert.equal(homeFor("supervisor"), "/office");
});

test("sin sesión no hay Authorization", () => {
  const headers = authHeaders(null) as Record<string, string>;
  assert.equal(headers.authorization, undefined);
});
