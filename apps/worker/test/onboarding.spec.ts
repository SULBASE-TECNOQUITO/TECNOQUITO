import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { maskEmail } from "../src/onboarding";
import { applyMigrations } from "./apply-migrations";

beforeAll(applyMigrations);

const origin = "http://example.com";

function headers(extra?: HeadersInit): Headers {
  return new Headers({
    origin,
    "content-type": "application/json",
    ...Object.fromEntries(new Headers(extra).entries()),
  });
}

async function createVerifiedClient(email: string, name: string, password = "ClaveSegura1!") {
  const signUp = await exports.default.fetch(
    new Request(`${origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ name, email, password }),
    }),
  );
  expect(signUp.status).toBe(200);
  await env.DB.prepare(`update "user" set emailVerified = 1, phone = '+593991234567' where email = ?`)
    .bind(email)
    .run();
  const signIn = await exports.default.fetch(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(signIn.status).toBe(200);
  return signIn.headers.get("set-auth-token") ?? "";
}

describe("onboarding de clientes", () => {
  it("enmascara correos correctamente", () => {
    expect(maskEmail("kpalvarez@hotmail.com")).toBe("kp*****ez@h*****l.com");
    expect(maskEmail("ab@cd.ec")).toBe("a*@c*.ec");
    expect(maskEmail("juan.perez@tecnoquito.ec")).toBe("ju******ez@te******to.ec".replace("te******to", "t********o"));
  });

  it("permite auto-alta como persona natural, bloquea cédula duplicada con correo enmascarado y permite alta como empresa", async () => {
    const tokenNatural = await createVerifiedClient("kpalvarez@hotmail.com", "Kevin Alvarez");

    // Formato inválido → 400
    const badRuc = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenNatural}` }),
        body: JSON.stringify({
          companyType: "natural",
          name: "Kevin Alvarez",
          ruc: "12345",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. Amazonas N34-12",
        }),
      }),
    );
    expect(badRuc.status).toBe(400);

    // Dígito verificador ecuatoriano inválido → 400
    const badCheckDigit = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenNatural}` }),
        body: JSON.stringify({
          companyType: "natural",
          name: "Kevin Alvarez",
          ruc: "1712345678",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. Amazonas N34-12",
        }),
      }),
    );
    expect(badCheckDigit.status).toBe(400);

    // Alta válida como persona natural con cédula válida de Ecuador
    const okNatural = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenNatural}` }),
        body: JSON.stringify({
          companyType: "natural",
          name: "Kevin Alvarez",
          ruc: "1710034065",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. Amazonas N34-12",
        }),
      }),
    );
    expect(okNatural.status).toBe(201);

    const meAfter = await exports.default.fetch(
      new Request(`${origin}/v1/me`, { headers: headers({ authorization: `Bearer ${tokenNatural}` }) }),
    );
    const meBody = (await meAfter.json()) as { pendingCompanyLink: boolean; company: { ruc: string } | null };
    expect(meBody.pendingCompanyLink).toBe(false);
    expect(meBody.company?.ruc).toBe("1710034065");

    // Mismo usuario no puede crear una segunda empresa
    const secondCompany = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenNatural}` }),
        body: JSON.stringify({
          companyType: "juridica",
          name: "Otra Empresa",
          ruc: "1790011674001",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. Patria 100",
        }),
      }),
    );
    expect(secondCompany.status).toBe(409);

    // Segundo usuario con otro correo intenta registrar la misma cédula → 409 con correo enmascarado
    const tokenDup = await createVerifiedClient("otro-correo@gmail.com", "Kevin Otro");
    const dupRes = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenDup}` }),
        body: JSON.stringify({
          companyType: "natural",
          name: "Kevin Otro",
          ruc: "1710034065",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. Colón 200",
        }),
      }),
    );
    expect(dupRes.status).toBe(409);
    const dupBody = (await dupRes.json()) as { code: string; maskedEmail: string; error: string };
    expect(dupBody.code).toBe("ruc_exists");
    expect(dupBody.maskedEmail).toBe("kp*****ez@h*****l.com");
    expect(dupBody.error).toContain("Ya ha sido registrado con el correo kp*****ez@h*****l.com");

    // Ese segundo usuario sí puede registrarse como empresa con RUC jurídico válido distinto
    const okJuridica = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenDup}` }),
        body: JSON.stringify({
          companyType: "juridica",
          name: "Servicios XYZ S.A.",
          ruc: "1790011674001",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. 6 de Diciembre y Orellana",
          locationLabel: "Oficina Norte",
        }),
      }),
    );
    expect(okJuridica.status).toBe(201);

    // La cédula ya registrada también bloquea el RUC de persona natural (cédula + 001).
    const tokenRuc = await createVerifiedClient("ruc-natural@gmail.com", "Kevin Ruc");
    const dupNaturalRuc = await exports.default.fetch(
      new Request(`${origin}/v1/onboarding/company`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${tokenRuc}` }),
        body: JSON.stringify({
          companyType: "natural",
          name: "Kevin Ruc",
          ruc: "1710034065001",
          provinceId: "pichincha",
          cantonId: "quito",
          address: "Av. Amazonas 100",
        }),
      }),
    );
    expect(dupNaturalRuc.status).toBe(409);
  });
});
