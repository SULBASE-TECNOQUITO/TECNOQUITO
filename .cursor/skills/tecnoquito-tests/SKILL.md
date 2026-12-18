---
name: tecnoquito-tests
description: >-
  Escribir y ejecutar pruebas en tecnoquito-cloudfare (Worker Vitest+D1, mobile
  lógica pura). Usar al implementar reglas de negocio, authz, inventario,
  catálogo, tickets, o antes de cerrar un punto del PLAN o abrir/actualizar un PR.
---

# Pruebas — Tecnoquito (Cloudflare Worker + Expo)

Instrucciones para **cualquier agente** (Cursor, Claude, ChatGPT, etc.). El repo también resume esto en [AGENTS.md](../../../AGENTS.md).

## Cuándo hace falta un test

- Cambias **reglas de negocio**, validaciones, authz por rol, SQL con lógica nueva, parsers, o fechas (Bogotá).
- Arreglas un bug que podría volver a aparecer.
- **No** hace falta test por cada pantalla React ni por estilos.

## Comandos (obligatorios antes de PR o cerrar PLAN)

Desde la **raíz del repo**:

```bash
npm run check
npm test
```

`npm run check` = TypeScript del worker (el CI falla aunque `npm test` pase).  
`npm test` = worker (Vitest) + mobile (`node --test`).

## Worker — `apps/worker`

- Herramienta: **Vitest** con pool de Cloudflare / D1 de prueba.
- Ubicación: `apps/worker/test/*.spec.ts`.
- **Plantillas:** copiar estilo de:
  - `test/flow.spec.ts` — flujos HTTP end-to-end contra el worker.
  - `test/inventory.spec.ts` — inventario y stock.
  - `test/authz.spec.ts` — permisos por rol.
- Nuevas tablas: migración en `apps/worker/migrations/` y, si aplica, aserciones en `test/schema.spec.ts`.
- No inventar la interfaz `Env`; usar tipos de `wrangler types`.

## Mobile — `apps/mobile`

- Prioridad: lógica en **`.ts` sin UI** (funciones puras, validadores, gates).
- Herramienta: `node --test` (ver script `test` en `apps/mobile/package.json`).
- **Plantillas:**
  - `src/inventory-scan-gate.test.mjs` + `inventory-scan-gate.ts`
  - `src/api.test.ts`, `src/surfaces.test.ts`
- Mapas, cámara, PDF, navegación: prueba manual o E2E más adelante; no mockear Leaflet/MapLibre en unitarios salvo necesidad clara.

## Qué evitar

- Tests que solo comprueban que React renderiza o que un mock devuelve lo mismo que le pusiste.
- Secrets o URLs reales en tests; usar entorno de Vitest / fixtures locales.
- Duplicar skills de Cloudflare en el repo; seguir [AGENTS.md](../../../AGENTS.md) (plugin en Cursor).

## Checklist rápido para el agente

1. ¿Hay comportamiento nuevo o corregido? → test en worker o mobile según arriba.
2. `npm run check` y `npm test` en raíz.
3. Si el cambio es un punto de [PLAN.md](../../../PLAN.md), marcar casilla solo si ambos pasan.