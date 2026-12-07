import { env } from "cloudflare:workers";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

describe("health", () => {
  it("responde 200 cuando D1 contesta", async () => {
    const ctx = createExecutionContext();
    const response = await worker.fetch(new IncomingRequest("http://example.com/health"), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, storage: "d1" });
  });

  it("responde 404 en rutas de API desconocidas", async () => {
    const ctx = createExecutionContext();
    const response = await worker.fetch(new IncomingRequest("http://example.com/v1/no-existe"), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("sirve la web en las rutas de la app", async () => {
    const ctx = createExecutionContext();
    const response = await worker.fetch(new IncomingRequest("http://example.com/client"), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type") ?? "").toContain("text/html");
    expect(await response.text()).toContain("TecnoQuito");
  });
});
