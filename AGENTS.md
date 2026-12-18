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

## Flujo de trabajo (ramas, entornos, secretos y dependencias)

- **Entornos:** existen tres entornos independientes con su propia base de datos D1 y bucket R2: **local** (en la PC del desarrollador), **staging** (borrador previo a producción, rama `staging`) y **producción** (usuarios reales, rama `main`).
- **Ramas y PRs:**
  - Nunca editar ni hacer push directo a `staging` ni a `main`.
  - Cada cambio nuevo sale de una rama creada desde `staging`.
  - Abrir PR hacia `staging` y esperar a que el check `Verify (typecheck, test, build)` esté en verde. Al fusionar, GitHub Actions despliega `staging` automáticamente y borra la rama del PR.
  - Para pasar cambios a producción, abrir un PR de `staging` hacia `main` y fusionar **solo con confirmación explícita del usuario**. Al fusionar en `main`, GitHub Actions despliega producción.
- **Secretos y 1Password:**
  - **1Password** es la fuente de verdad para secretos y contraseñas (`op://Tecnoquito/...`). Nunca pegar secretos en el repo, ni en archivos commiteados, ni en `EXPO_PUBLIC_*`.
  - **Local:** si hace falta correr el Worker en local, generar `apps/worker/.dev.vars` (ignorado por git) desde la plantilla `apps/worker/.dev.vars.op` con `npm run env:pull`. Al terminar o si no se usa, mantener `.dev.vars` borrado.
  - **Staging y producción:** al desplegar (automático o manual vía `workflow_dispatch` en GitHub Actions), el workflow carga los secretos desde 1Password y los sincroniza con Cloudflare (`wrangler secret bulk`). Para rotar credenciales, actualizarlas en 1Password (y en el proveedor externo si corresponde) y ejecutar el workflow de deploy.
- **Actualización de librerías (Dependabot):**
  - `.github/dependabot.yml` revisa actualizaciones semanalmente.
  - Las actualizaciones menores y de parche (`minor` y `patch`) se agrupan en un solo PR semanal para evitar ruido.
  - Todos los PRs de Dependabot apuntan primero a `staging` para probarlos antes de pasar a `main`.
  - No hay auto-merge, especialmente en versiones mayores (`major`), que se revisan manualmente antes de fusionar.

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
