# Tecnoquito en Cloudflare — checklist

Producto nuevo en Cloudflare (Workers, D1, R2, correo y assets). Sin Go ni Supabase. Sin migrar datos de producción. App Expo como cliente único (web ahora, iOS/Android después).

Cumplir los puntos **en orden**. Cada punto cierra solo cuando su suite de tests pasa. No marcar un punto a medias.

## Decisiones

- Datos: esquema nuevo y vacío. Semilla solo del catálogo Ricoh. No se copian empresas, tickets, usuarios ni objetos del R2 actual.
- Front: portar `tecnoquito/apps/mobile` (Expo, tres superficies). Sustituir el cliente Supabase por HTTP a la API de Workers.
- Un solo Worker con Workers Static Assets para la PWA. El contrato API queda listo para iOS/Android (Bearer, deep link `tecnoquito://`, push Expo).
- CLI: Wrangler y `wrangler.jsonc`. No usar el CLI `cf` (beta) salvo petición explícita.
- Skills: ver [AGENTS.md](./AGENTS.md). No copiar el plugin de Cloudflare al repo.

```mermaid
flowchart LR
  expo["Expo web luego iOS Android"] --> worker["Worker API y assets"]
  worker --> d1["D1"]
  worker --> r2["R2 privado"]
  worker --> mail["Email Sending"]
  worker --> logs["Workers Logs y Traces"]
```

## Auth, roles, sesiones, cifrado

- **Better Auth** sobre D1 (librería en el Worker, no un segundo servicio).
- Sin registro público. Oficina invita (`client`, `technician`, `supervisor`).
- Helpers de autorización por rol sustituyen el RLS de Supabase.
- Web: cookie `HttpOnly`, `Secure`, `SameSite=Lax`. Bearer desde el día uno (Better Auth) para nativo.
- Hash de contraseña de Better Auth (scrypt). Token de sesión solo como hash. Comparación en tiempo constante.
- `BETTER_AUTH_SECRET` solo como secreto de Wrangler. Nunca en el repo ni en el bundle de Expo.
- Turnstile en login y “olvidé mi contraseña”, verificado en el Worker.
- R2 privado. Informes, firmas y selfies nunca públicos. Subida por URL prefirmada.
- Logs sin correo, teléfono, tokens ni cuerpos. TLS en Cloudflare. Sin cifrado campo a campo en D1.

## Pruebas y monitoreo

- Lógica pura (estados, sugerencia, agrupado) con Vitest.
- HTTP, D1 y R2 con `@cloudflare/vitest-pool-workers`.
- Desde el primer Worker: `observability.enabled`, `observability.traces.enabled`, logs JSON, `GET /health` con ping a D1.
- Sin Analytics Engine ni Tail Workers en esta etapa.

## Puntos

- [x] **1. Esqueleto del Worker** — `wrangler.jsonc` con fecha de compatibilidad del día, health, observabilidad y un test que pasa.
- [x] **2. Migraciones D1** — SQLite: usuarios Better Auth, empresas, ubicaciones, equipos, tickets, eventos, informes, rutas, anuncios, tokens de push. Sin enums ni arrays de Postgres; ids texto; checks en SQL.
- [x] **3. Better Auth** — login, logout, sesión cookie y Bearer, reset, invitación de supervisor. Tests: clave mala, sesión vencida, rol equivocado.
- [x] **4. Autorización** — helpers de visibilidad por rol y tests.
- [x] **5. Catálogo** — semilla Ricoh y lectura del catálogo.
- [x] **6. Lecturas de negocio** — empresas, ubicaciones, equipos, tickets acotados por rol.
- [x] **7. Escrituras de ticket** — alta, transición, agenda, reasignar, cambio de sede. Máquina de estados cubierta por tests.
- [x] **8. Rutas** — sugerencia de técnico y armar/publicar ruta del día.
- [x] **9. R2** — presign de subida y lectura autorizada de fotos, firma, PDF y selfie.
- [x] **10. Correo** — Cloudflare Email Sending (invitación y aviso de clave). Si el dominio no está dado de alta: adaptador + test del adaptador; no marcar el envío real como hecho.
- [x] **11. Portar Expo** — cliente, técnico y oficina en `apps/mobile`. La web exportada está en `apps/worker/public` y el Worker la sirve.
- [x] **12. Push Expo** — guardar token y enviar en las transiciones que hoy disparan push. Mapa en vivo en D1. Durable Objects solo si más adelante hace falta WebSocket.

- [x] **13. Inventario desde Catálogo** — códigos de fábrica, existencias por producto, impresoras por número de serie e historial de entradas y salidas. Lectura desde la cámara web del celular y desde lectores en modo teclado.
- [x] **14. Recepción de impresoras por lote** — selección del modelo, lectura continua de seriales, resumen editable y aplicación de la entrada completa.
- [x] **15. Alquiler de impresoras** — asignación a un cliente y sede con vencimiento opcional y salida de stock. La impresora aparece de inmediato en Mis equipos del cliente, sin paso de confirmación. Al asignar se elige **Renta** (vencimiento opcional, renovar y devolver) o **Compra** (sin vencimiento, no se renueva ni se devuelve). El inventario se divide en "En stock", "Rentadas" y "Compradas". También se asigna desde la sede del cliente (`+ Impresora`, origen "Del inventario"); las series del inventario no se registran a mano como equipo del cliente.
- [x] **16. Devolución y renovación de alquileres** — desde el detalle de la impresora en Oficina. La devolución regresa la impresora al stock y la renovación amplía el vencimiento. Ambas quedan en el historial con fecha, hora y responsable.
- [ ] **17. Despliegue a producción** — por ahora todo el trabajo (puntos 13 a 16) está **solo en local**. Pendiente: aplicar las migraciones `0021` a `0027` en D1 remoto, desplegar el Worker y probar en producción.

## Fuera de alcance (por ahora)

- OCR.
- Publicación en App Store / Play Store.
- Migración de datos de producción (Supabase / R2 actual).
- Selfie nativa: en web sigue `FaceDetector`; en iOS/Android se decide después del punto 11.
