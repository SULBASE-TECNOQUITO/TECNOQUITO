# Instrucciones para agentes — tecnoquito-cloudfare

Este repo es el producto Cloudflare de Tecnoquito. El checklist vive en [PLAN.md](./PLAN.md). Cumplir un punto a la vez, en orden, y no cerrar un punto si la suite falla.

El proyecto de referencia (código a portar, no a modificar aquí sin pedirlo) está en `/home/ubuntu/tecnoquito`.

## Orden de skills Cloudflare

No copiar el plugin de Cloudflare a este repo: las skills se quedan desactualizadas. Leerlas desde el plugin instalado en Cursor y, ante duda de API o límites, ir a la documentación oficial (`https://developers.cloudflare.com/...`).

En **cada** punto de implementación, leer en este orden:

1. **`cloudflare`** — mapa de productos y decisión de binding.  
   Plugin: `~/.cursor/plugins/cache/cursor-public/cloudflare/*/skills/cloudflare/SKILL.md`
2. **`workers-best-practices`** — fecha de compatibilidad, secrets, logs/traces, anti-patrones.  
   Plugin: `.../skills/workers-best-practices/SKILL.md`
3. **`wrangler`** — `wrangler.jsonc`, entornos, secrets, tipos, tests locales, deploy.  
   Plugin: `.../skills/wrangler/SKILL.md`

Luego, **solo** la skill o referencia del producto del punto:

| Punto / necesidad | Skill o referencia |
|-------------------|--------------------|
| D1, migraciones, queries | `cloudflare` → `references/d1/` |
| R2, presign, binding | `cloudflare` → `references/r2/` |
| Correo transaccional | `cloudflare-email-service` |
| Turnstile (login / reset) | `turnstile-spin` |
| Static Assets (PWA) | `cloudflare` → `references/static-assets/` |
| Queues / Cron | `cloudflare` → `references/queues/`, `references/cron-triggers/` |
| Mapa en vivo con WebSocket (más adelante) | `durable-objects` |
| Observabilidad | `cloudflare` → `references/observability/` |
| Tests con workerd | docs de Workers testing + Vitest pool de Cloudflare |

No cargar `cf` CLI, `nextjs-on-cloudflare`, Sandbox ni Agents SDK salvo petición explícita. Este producto es Worker + Expo, no Next.js.

## Reglas de trabajo

- Un punto del [PLAN.md](./PLAN.md) por vez. Marcar la casilla solo cuando los tests de ese punto pasan.
- No editar `/home/ubuntu/tecnoquito` salvo que el usuario lo pida (el port de Expo se hace **dentro** de este repo).
- Secrets solo vía Wrangler (`wrangler secret put` / `.dev.vars` local, ignorado por git). Nunca en el código ni en `EXPO_PUBLIC_*`.
- Preferir bindings (`env.DB`, `env.MEDIA`, `env.SEND_EMAIL`) frente a llamadas REST con API token desde el Worker.
- Generar tipos con `wrangler types`; no inventar a mano la interfaz `Env`.
- Logs estructurados JSON: request id, ruta, status. Sin PII (correo, teléfono, tokens, cuerpos).
- Auth: Better Auth sobre D1. Cookie en web; Bearer desde el día uno para nativo.
- Autorización en helpers del Worker (roles `client` | `technician` | `supervisor`). D1 no tiene RLS.

## Pruebas (cualquier agente: Cursor, Claude, ChatGPT, …)

- Skill del repo (detalle y plantillas): [.cursor/skills/tecnoquito-tests/SKILL.md](./.cursor/skills/tecnoquito-tests/SKILL.md).
- Antes de **cerrar un punto del PLAN** o dar por lista una **PR** hacia `staging` / `main`:

  ```bash
  npm run check
  npm test
  ```

  El CI en GitHub ejecuta ambos más `build`; un PR puede fallar en typecheck aunque solo hayas corrido `npm test` en local.
- Worker: tests en `apps/worker/test/*.spec.ts` (Vitest + D1). Mobile: lógica pura en `.ts` con `node --test` (ver ejemplos en `apps/mobile/src/*.test.*`).

## Comandos esperados (cuando exista el Worker)

```bash
# Desarrollo local
npx wrangler dev

# Migraciones D1
npx wrangler d1 migrations apply <DB_NAME> --local

# Tipos
npx wrangler types

# Typecheck worker + tests (antes de PR o cerrar un punto del PLAN)
npm run check
npm test
```

Los nombres exactos de scripts y base D1 se fijan en el punto 1.
