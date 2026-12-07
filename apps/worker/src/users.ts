import { createAuth, isRole } from "./auth";
import { queueMail } from "./mail";

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

export async function bootstrapSupervisor(env: Env, request: Request): Promise<Response> {
  const count = await env.DB.prepare(`select count(*) as n from "user"`).first<{ n: number }>();
  if ((count?.n ?? 0) > 0) {
    return json(409, { error: "already_initialized" });
  }
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    name?: string;
    password?: string;
  } | null;
  if (!body?.email || !body.name || !body.password || body.password.length < 8) {
    return json(400, { error: "invalid_body" });
  }

  const auth = createAuth(env);
  const ctx = await auth.$context;
  const password = await ctx.password.hash(body.password);
  const user = await ctx.internalAdapter.createUser(
    {
      email: body.email,
      name: body.name,
      role: "supervisor",
      emailVerified: true,
      active: true,
    },
    { method: "admin" },
  );
  await ctx.internalAdapter.createAccount(
    {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password,
    },
  );
  return json(201, { id: user.id, role: "supervisor" });
}

export async function inviteUser(env: Env, request: Request): Promise<Response> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  const role = session?.user.role;
  if (!session || role !== "supervisor") {
    return json(403, { error: "forbidden" });
  }

  const body = (await request.json().catch(() => null)) as {
    email?: string;
    name?: string;
    role?: string;
    phone?: string;
  } | null;
  if (!body?.email || !body.name || !body.role || !isRole(body.role)) {
    return json(400, { error: "invalid_body" });
  }

  const ctx = await auth.$context;
  const password = await ctx.password.hash(`${crypto.randomUUID()}${crypto.randomUUID()}`);
  const user = await ctx.internalAdapter.createUser(
    {
      email: body.email,
      name: body.name,
      role: body.role,
      phone: body.phone,
      emailVerified: false,
      active: true,
    },
    { method: "admin" },
  );
  await ctx.internalAdapter.createAccount(
    {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password,
    },
  );

  await queueMail(env, body.email, "Invitación a TecnoQuito", "Oficina te creó una cuenta. Usa «olvidé mi contraseña» para definirla.");

  if (body.role === "technician") {
    await env.DB.prepare(
      `insert into technicians (user_id, specialty, active) values (?, 'Ricoh', 1)`,
    )
      .bind(user.id)
      .run();
  }
  return json(201, { id: user.id, role: body.role });
}
