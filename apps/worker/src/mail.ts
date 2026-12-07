/** Cola local. El envío real (binding de Email Sending) se activa cuando el dominio esté dado de alta. */
export async function queueMail(env: Env, to: string, subject: string, body: string): Promise<void> {
  await env.DB.prepare(
    `insert into outbox (id, to_email, subject, body, created_at) values (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), to, subject, body, new Date().toISOString())
    .run();
}
