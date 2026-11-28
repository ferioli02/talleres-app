# Sprint 2 (parte 2) · Pagar con Mercado Pago y pagos duplicados · Plan

> **Para agentes:** TDD. Sin commits (los aprueba Lucio). Sin tocar Supabase real ni Mercado Pago real.

**Objetivo:** el adulto responsable paga uno o varios cargos con Mercado Pago (Checkout Pro); el cargo queda pagado **solo** cuando el servidor verifica el aviso de Mercado Pago (firma + consulta del pago). Un pago a medias se libera a los 30 minutos. Si un cargo termina pagado dos veces, el segundo pago queda **marcado para devolver** y la comisión lo ve.

**Spec:** PRD.md (Familia: solo el responsable paga; casos "Se intenta pagar dos veces el mismo mes" y "Un pago con Mercado Pago queda a medias"; pruebas 3 y 5) y SEGURIDAD.md (reglas 1, 6, 8, 13, 19; extras A y B).

**Estado de credenciales:** Lucio todavía no cargó `MP_ACCESS_TOKEN` (de prueba) ni la clave de avisos. Todo se prueba con Mercado Pago simulado. Nada de claves en el repo.

## Restricciones globales

- Claves solo como secretos de Edge Functions: `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`. Nunca `EXPO_PUBLIC_`.
- Moneda ARS. El monto que confirma Mercado Pago tiene que ser **igual** al total del intento; si no, no se acredita y se anota.
- "En proceso" = intento `en_proceso` con `vence_en > now()` (30 minutos desde que se crea). Sin tareas programadas: el vencimiento se calcula al leer.
- Un cargo en proceso no se puede volver a pagar ni cobrar en efectivo hasta que venza el intento o se confirme. Excepción: si el efectivo se cobra igual por error de tiempos, el aviso de MP posterior genera el pago marcado para devolver.
- Idempotencia: el mismo aviso (mismo `payment_id`) procesado dos veces no duplica nada.
- Errores para el usuario en castellano simple; detalle solo en logs del servidor, sin DNI, tokens ni datos de tarjeta.
- Código mínimo. Lógica pura de las Edge Functions en módulos TypeScript sin APIs de Deno (Web Crypto y fetch inyectado), para probarla con Jest.

## Diseño

1. **Base** (`supabase/migrations/20261128000019_mercado_pago.sql`):
   - `intentos_pago (id uuid pk default gen_random_uuid(), chico_id, adulto_id, cargos bigint[] not null, total numeric(12,2), estado text check in ('en_proceso','aprobado','rechazado'), preferencia_id text, pago_mp_id text unique, creado_en, vence_en timestamptz not null)`. RLS; lectura directa solo comisión.
   - `pagos` suma `a_devolver boolean not null default false` y `pago_mp_id text unique null`. En un pago `a_devolver`, `pago_cargos` no aplica (el cargo ya estaba pagado): guardar los cargos en `pagos.cargos_duplicados bigint[]` o equivalente mínimo.
   - `iniciar_pago(p_chico uuid, p_cargos bigint[]) returns table(intento uuid, total numeric, items jsonb)`: solo el **adulto responsable con vínculo aprobado**; cargos del chico, `pendiente`, sin intento vigente; lista no vacía. Anota `pago_iniciado`.
   - `guardar_preferencia(p_intento uuid, p_preferencia text)` y `confirmar_pago_mp(p_intento uuid, p_pago_mp text, p_monto numeric, p_estado text)`: **solo service_role** (revocar a public, anon, authenticated). `confirmar_pago_mp` con estado `approved` y monto igual: si todos los cargos siguen `pendiente` → pago `mercadopago`, cobro `familia`, `pago_cargos`, cargos `pagado`, intento `aprobado`; si alguno ya estaba pagado → pago `a_devolver = true` por el total, cargos sin tocar, anota `pago_para_devolver`. Otros estados → intento `rechazado` (libera). Monto distinto → no acredita, anota `pago_monto_distinto`. Mismo `p_pago_mp` otra vez → no hace nada.
   - `cobrar_efectivo` (última versión, 017) rechaza cargos con intento vigente: "Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos."
   - `estado_cuenta` (018) devuelve también `en_proceso boolean`.
   - `historial_pagos` devuelve `a_devolver`; nueva `pagos_para_devolver()` (comisión) o filtro equivalente mínimo.
2. **Edge Functions** (`supabase/functions/`):
   - `_shared/mercadopago.ts`: `armarPreferencia(intento, items, urls)`, `verificarFirma({ xSignature, xRequestId, dataId, secret })` según la documentación vigente de avisos (webhooks) de Mercado Pago: verificá el formato exacto del manifiesto y la cabecera `x-signature` en mercadopago.com.ar/developers antes de implementarlo y citá la URL en un comentario. `procesarAviso({ cuerpo, cabeceras, fetch, secretos, confirmar })`.
   - `crear-pago/index.ts`: recibe `{ chico, cargos }` con el JWT del usuario; llama `iniciar_pago` como ese usuario; crea la preferencia en MP (`external_reference` = intento, `notification_url` = la URL de `aviso-mp`, `back_urls` a `/familia/pago`, `expiration_date_to` = vence_en); guarda la preferencia con service_role; devuelve `init_point` (en modo prueba, el `sandbox_init_point` si corresponde según la documentación vigente).
   - `aviso-mp/index.ts`: sin JWT (`verify_jwt = false` en `supabase/config.toml` o el mecanismo vigente); verifica la firma; consulta `GET /v1/payments/{id}` con el token; llama `confirmar_pago_mp`. Responde 200 rápido aun si ya estaba procesado; 401 si la firma no vale.
3. **App:**
   - Familia: en el detalle de lo que debe, el **responsable** elige cargos y toca "Pagar con Mercado Pago" → llama `crear-pago` y abre el `init_point`. El vinculado no responsable no ve el botón. Los cargos en proceso dicen "Pago en proceso" y no se pueden elegir.
   - `src/app/familia/pago.tsx`: pantalla de vuelta ("Estamos confirmando tu pago…", consulta el estado cada pocos segundos un rato; si se acreditó, "Pago acreditado"; si no, "Todavía no se acreditó. Si pagaste, se va a ver en unos minutos.").
   - Comisión y store, Pagos: los pagos `a_devolver` se ven marcados "Para devolver".

## Pruebas mínimas

- Base: solo el responsable inicia; vinculado no responsable, otra familia, anon → error; cargo ya en proceso → error; vencido el intento (vence_en en el pasado) → se puede iniciar otro y cobrar en efectivo; confirmar aprobado acredita; repetir el mismo aviso no duplica; monto distinto no acredita; cargo ya pagado en efectivo → pago `a_devolver`; authenticated no puede ejecutar `confirmar_pago_mp` ni `guardar_preferencia`.
- `_shared`: firma válida/ inválida/ con ts viejo si la doc lo pide; `procesarAviso` con fetch simulado: aprobado, rechazado, pago inexistente, firma mala (no consulta a MP).
- Pantallas: botón solo para el responsable; abre el link que devuelve la función; "Pago en proceso"; pantalla de vuelta en sus tres estados; "Para devolver" en Pagos.

## Pendiente de Lucio (anotar en el informe, no bloquea)

Crear la aplicación en Mercado Pago (modo prueba), cargar `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` en los secretos de Supabase, configurar la URL de avisos en Mercado Pago y crear un comprador de prueba. Desplegar las Edge Functions (lo hace Claude con el "aprobado").
