/** Guarda en outbox y, si hay Resend, envía de verdad. */

type MailEnv = Env & {
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function appOrigin(env: MailEnv): string {
  return String(env.BETTER_AUTH_URL || "")
    .replace(/\/$/, "")
    .replace(/\/api\/auth$/, "");
}

function logoUrl(env: MailEnv): string {
  const origin = appOrigin(env);
  return origin ? `${origin}/logo-tecnoquito.png` : "";
}

function linkifyPlain(body: string): { text: string; html: string } {
  const urlMatch = body.match(/https?:\/\/\S+/);
  if (!urlMatch) {
    return { text: body, html: `<p>${escapeHtml(body)}</p>` };
  }
  const url = urlMatch[0]!;
  const before = body.slice(0, urlMatch.index).trim();
  const after = body.slice((urlMatch.index ?? 0) + url.length).trim();
  const parts = [
    before ? `<p>${escapeHtml(before)}</p>` : "",
    `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`,
    after ? `<p>${escapeHtml(after)}</p>` : "",
  ].filter(Boolean);
  return { text: body, html: parts.join("\n") };
}

function brandedEmailHtml(
  env: MailEnv,
  opts: {
    preheader: string;
    title: string;
    intro: string;
    link: string;
    cta: string;
    outro?: string;
  },
): string {
  const logo = logoUrl(env);
  const logoBlock = logo
    ? `<img src="${escapeHtml(logo)}" width="180" height="72" alt="TecnoQuito" style="display:block;margin:0 auto;max-width:180px;height:auto;border:0;" />`
    : `<div style="font-size:22px;font-weight:800;color:#e60012;letter-spacing:-0.02em;">TecnoQuito</div>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1c1c;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #ececec;">
          <tr>
            <td style="padding:28px 28px 12px;text-align:center;background:linear-gradient(180deg,#fff5f5 0%,#ffffff 100%);">
              ${logoBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 0;text-align:center;">
              <div style="height:3px;width:56px;margin:0 auto 20px;border-radius:999px;background:#e60012;"></div>
              <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;font-weight:800;color:#1a1c1c;">${escapeHtml(opts.title)}</h1>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#52525b;">${escapeHtml(opts.intro)}</p>
              <a href="${escapeHtml(opts.link)}" style="display:inline-block;padding:14px 28px;background:#e60012;color:#ffffff;border-radius:999px;text-decoration:none;font-size:15px;font-weight:700;">${escapeHtml(opts.cta)}</a>
              <p style="margin:22px 0 0;font-size:12px;line-height:1.5;color:#71717a;">
                Si el botón no funciona, copia y pega este enlace en tu navegador:<br/>
                <a href="${escapeHtml(opts.link)}" style="color:#e60012;word-break:break-all;">${escapeHtml(opts.link)}</a>
              </p>
              ${
                opts.outro
                  ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#71717a;">${escapeHtml(opts.outro)}</p>`
                  : ""
              }
            </td>
          </tr>
          <tr>
            <td style="padding:28px;text-align:center;border-top:1px solid #f4f4f5;">
              <p style="margin:0;font-size:12px;color:#a1a1aa;">© TecnoQuito · Servicio técnico</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendWithResend(env: MailEnv, to: string, subject: string, text: string, html: string): Promise<void> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) return;

  const from = (env.RESEND_FROM?.trim() || "TecnoQuito <onboarding@resend.dev>").trim();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text,
      html,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(
      JSON.stringify({
        route: "resend",
        status: response.status,
        ok: false,
        detail: detail.slice(0, 200),
      }),
    );
  }
}

export async function queueMail(env: Env, to: string, subject: string, body: string): Promise<void> {
  const mailEnv = env as MailEnv;
  const { text, html } = linkifyPlain(body);
  await mailEnv.DB.prepare(
    `insert into outbox (id, to_email, subject, body, created_at) values (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), to, subject, text, new Date().toISOString())
    .run();
  await sendWithResend(mailEnv, to, subject, text, html);
}

/** Correo con CTA (invitación / reset) y plantilla de marca. */
export async function queueMailWithLink(
  env: Env,
  to: string,
  subject: string,
  opts: {
    title?: string;
    preheader?: string;
    intro: string;
    link: string;
    cta: string;
    outro?: string;
  },
): Promise<void> {
  const mailEnv = env as MailEnv;
  const title = opts.title?.trim() || subject;
  const preheader = opts.preheader?.trim() || opts.intro;
  const text = [title, opts.intro, opts.link, opts.outro].filter(Boolean).join("\n\n");
  const html = brandedEmailHtml(mailEnv, {
    preheader,
    title,
    intro: opts.intro,
    link: opts.link,
    cta: opts.cta,
    outro: opts.outro,
  });

  await mailEnv.DB.prepare(
    `insert into outbox (id, to_email, subject, body, created_at) values (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), to, subject, text, new Date().toISOString())
    .run();
  await sendWithResend(mailEnv, to, subject, text, html);
}
