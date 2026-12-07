export type ExpoMessage = { to: string; title: string; body: string; sound: "default" };

export function expoMessages(tokens: string[], title: string, body: string): ExpoMessage[] {
  return tokens.filter(Boolean).map((to) => ({ to, title, body, sound: "default" }));
}

export async function sendExpo(messages: ExpoMessage[]): Promise<void> {
  if (!messages.length) return;
  await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(messages),
  }).catch(() => undefined);
}

export async function notifyUsers(env: Env, userIds: string[], title: string, body: string): Promise<void> {
  if (!userIds.length) return;
  const marks = userIds.map(() => "?").join(",");
  const { results } = await env.DB.prepare(
    `select token from device_push_tokens where enabled = 1 and user_id in (${marks})`,
  )
    .bind(...userIds)
    .all<{ token: string }>();
  await sendExpo(expoMessages(results.map((row) => row.token), title, body));
}
