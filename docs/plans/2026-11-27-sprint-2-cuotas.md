# Sprint 2 (parte 1) · Cuotas, extras, efectivo e historial · Plan

> **Para agentes:** usar superpowers:subagent-driven-development. Pasos con checkbox.

**Objetivo:** que la comisión habilite meses (con extras), cobre en efectivo, perdone deuda y vea el historial; que el store tenga su panel de cuotas (quién debe, quién está al día, cómo se pagó, cobro en efectivo); y que la familia vea en el carnet "Al día"/"Debe" con el detalle de lo que debe.

**Arquitectura:** la deuda vive en una tabla `cargos` (una fila por socio, mes y concepto, con su monto congelado). Los pagos se anotan en `pagos` + `pago_cargos`; un cargo se paga una sola vez (índice único). Todo se escribe por funciones `security definer` que validan rol; la familia lee por funciones que filtran por vínculo.

**Stack:** Expo Router + Supabase (Postgres, RLS), Jest + PGlite.

**Spec:** PRD.md del Project (27/11): comisión (meses, extras, efectivo, perdón, historial), store (panel de cuotas), casos incómodos (No pagó al día 10, cambio de monto, extras, baja, pagar dos veces) y pruebas 4, 5, 15, 18, 21, 28 y 29. SEGURIDAD.md: reglas 4, 7, 8, 13, extra B.

**Fuera de esta parte:** S2-3 Mercado Pago y S2-4 pagos duplicados (esperan credenciales), S2-7 mails, productos y pedidos del store (tanda 2).

## Restricciones globales

- Vencimiento: día **10** del mes del cargo. "Debe" = algún cargo `pendiente` con `vence < current_date`.
- Montos `numeric(12,2)`, mayores que 0. Concepto de extra: 1 a 60 caracteres.
- Un cargo de cuota se congela con el monto del tipo de cuota **en el momento de habilitar el mes** (o de asignar el tipo, ver Tarea 1). Cambiar el monto del tipo no toca cargos ya creados.
- Becado (tipo con monto 0): no genera cargo de cuota; sí genera cargos de extras.
- Socio sin tipo de cuota: no genera cargo de cuota hasta que se le asigne; sí genera extras.
- Bajas: no generan cargos nuevos; lo que debían queda.
- Toda acción de la comisión que toca plata se anota en `actividad`.
- Textos rioplatenses y simples ("Cobrar en efectivo", "Perdonar deuda"). Montos con `formatearMonto` (ya existe).
- Comisión y admin con `aal2` (ya lo exige `es_comision()`). Store **sin** dos pasos: nueva `es_store() = tiene_rol('store')` (decisión de Lucio, 27/11: entra normal). Donde dice "comisión o store" se usa `es_comision() or es_store()`.
- El store ve el DNI siempre tapado (`'**.***.' || dni_final`) y nunca la fecha de nacimiento.
- Código mínimo: sin tablas ni pantallas que esta parte no use.

## Review focus

1. Habilitar el mismo mes dos veces, o agregar el mismo extra dos veces → no duplica cargos (idempotente / error claro).
2. Cobrar un cargo de otro socio, uno ya pagado o perdonado, o una lista vacía → rechazo sin cobrar nada (todo o nada).
3. Aprobar un socio o asignarle tipo de cuota con meses ya habilitados → recibe los cargos de los meses que **todavía no vencieron**, no los viejos.
4. Una familia (vínculo aprobado) ve solo los cargos de sus chicos; un adulto pendiente no ve ninguno; un vinculado no responsable ve pero no tiene botón de pagar.
5. Dos cobros en paralelo del mismo cargo → uno solo gana (índice único + `for update`).

---

### Tarea 1 · Meses, extras y cargos (base)

**Archivos:** `supabase/migrations/20261128000016_cuotas.sql`, `tests/db/cuotas.test.ts`.

**Produce:**
- `meses (periodo date primary key check (extract(day from periodo) = 1), vence date not null, creado_en timestamptz default now())`
- `extras (id int identity pk, periodo date references meses, concepto text, monto numeric(12,2), unique (periodo, concepto))`
- `cargos (id bigint identity pk, chico_id uuid references chicos, periodo date references meses, extra_id int references extras null, concepto text not null, monto numeric(12,2) not null check (monto > 0), vence date not null, estado text not null default 'pendiente' check (estado in ('pendiente','pagado','perdonado')), creado_en timestamptz default now())` con único `(chico_id, periodo, coalesce(extra_id, 0))`.
- RLS activado en las tres; sin políticas de escritura; lectura directa solo `es_comision()`.
- `habilitar_mes(p_periodo date) returns int` (comisión): crea el mes si no existe (vence = periodo + 9 días) y genera cargos de cuota para socios `activo` con tipo de monto > 0 (concepto `'Cuota ' || mes en castellano y año`, ej. "Cuota marzo 2027"). Devuelve cuántos cargos creó. Idempotente. Anota `mes_habilitado`.
- `agregar_extra(p_periodo date, p_concepto text, p_monto numeric) returns int` (comisión): el mes tiene que estar habilitado; crea el extra y un cargo para cada socio `activo`. Anota `extra_agregado`.
- `generar_cargos_pendientes(p_chico uuid)` (interna, sin execute para nadie): genera para ese socio los cargos de cuota y extras de meses con `vence >= current_date` que le falten. Se llama desde `aprobar_chico`, `asignar_tipo_cuota` e `importar_padron` (alta o pase a activo). Reescribir esas funciones con `create or replace` desde su última versión (015 para importar).

**Pruebas (fallan primero):**
- habilitar crea un cargo por socio activo con tipo > 0; becado y sin tipo, ninguno; baja, ninguno; repetir no duplica.
- el monto del cargo no cambia si después cambia el tipo de cuota.
- agregar extra: cargo para todos los activos, becados incluidos, con su concepto; mismo concepto dos veces en el mes → error "Ese extra ya está cargado en ese mes."; mes sin habilitar → error.
- aprobar o asignar tipo con un mes habilitado no vencido → recibe el cargo; con uno vencido → no.
- familia, anon y comisión con aal1 no pueden ejecutar ni leer nada de esto.

### Tarea 2 · Cobro en efectivo, perdón e historial (base)

**Archivos:** `supabase/migrations/20261128000017_pagos.sql`, `tests/db/pagos.test.ts`.

**Consume:** `cargos` de Tarea 1.

**Produce:**
- `pagos (id bigint identity pk, chico_id uuid references chicos, medio text check (medio in ('efectivo','mercadopago')), cobro text check (cobro in ('familia','comision','store')), cobrado_por uuid references auth.users, total numeric(12,2), creado_en timestamptz default now())`
- `pago_cargos (pago_id bigint references pagos, cargo_id bigint references cargos unique, monto numeric(12,2))` — el `unique` es la regla B.
- RLS; lectura directa solo comisión.
- `cobrar_efectivo(p_chico uuid, p_cargos bigint[]) returns bigint` (comisión o store; `cobro` = 'comision' si `es_comision()`, si no 'store'): bloquea los cargos (`for update`), exige que todos sean del socio y `pendiente`, lista no vacía; crea el pago con el total, los marca `pagado`. Todo o nada. Anota `cobro_efectivo` con chico, conceptos y total.
- `perdonar_deuda(p_cargos bigint[], p_motivo text) returns int` (comisión): solo `pendiente`; motivo obligatorio (1 a 200). Anota `deuda_perdonada`.
- `historial_pagos(p_desde date, p_hasta date, p_medio text, p_cobro text)` (comisión o store) → filas `(pago_id, fecha, chico, numero_socio, medio, cobro ('familia'|'comision'|'store'), conceptos text[], total)`, orden fecha desc. `p_cobro` filtra por la columna `cobro`, que se fija al cobrar (efectivo de comisión o admin = 'comision'; Mercado Pago = 'familia').

**Pruebas:**
- cobrar dos cargos → un pago con total = suma, cargos `pagado`, actividad anotada.
- cargo ajeno, ya pagado, perdonado o lista vacía → error y nada cambia.
- dos cobros del mismo cargo en transacciones paralelas → el segundo falla.
- perdonar sin motivo → error; con motivo → `perdonado` y anotado.
- historial filtra por medio y fechas y trae los conceptos por separado (prueba 28).

### Tarea 3 · Estado de cuenta (base)

**Archivos:** `supabase/migrations/20261128000018_estado_cuenta.sql`, `tests/db/estado-cuenta.test.ts`.

**Produce:**
- `estado_cuenta(p_chico uuid)` → filas `(cargo_id, concepto, monto, vence, estado, es_extra boolean)` de cargos `pendiente`, orden `vence, extra_id nulls first`. Permitido a comisión, store o a un adulto con vínculo **aprobado** a ese chico; si no, "No tenés permiso para hacer esto."
- `estado_socios(p_texto text default null)` (comisión o store) → `(chico_id, numero_socio, apellido, nombre, dni text tapado, categoria, debe boolean, deuda numeric)` de socios activos, orden apellido; si `p_texto` son 7-8 números busca por huella, si son números busca por socio, si no por nombre/apellido (ilike).
- `mis_chicos()` suma la columna `debe boolean` (algún pendiente vencido) y `deuda numeric` (suma de pendientes), solo cuando el vínculo está completo.

**Pruebas:** store (aal1 alcanza) usa `estado_socios`, `estado_cuenta`, `cobrar_efectivo` (queda `cobro='store'`) e `historial_pagos`; sin rol → error; store no puede `perdonar_deuda`, `habilitar_mes`, `agregar_extra` ni leer `chicos`/`cargos`/`pagos` directo. Familia aprobada ve sus cargos; adulto pendiente o de otra familia → error; `debe` falso antes del 10 y verdadero después (usar fechas relativas a `current_date`).

### Tarea 4 · Pantallas de la comisión: meses, extras, cobro, perdón

**Archivos:** `src/app/comision/cuotas.tsx` (sección "Meses que se cobran": habilitar mes, ver meses habilitados, agregar extra con concepto y monto), `src/app/comision/chico/[id].tsx` (lista de lo que debe con casillas, "Cobrar en efectivo" con confirmación y total, "Perdonar deuda" con motivo), pruebas en `tests/comision-cuotas.test.tsx` y `tests/comision-chico.test.tsx`.

**Consume:** `habilitar_mes`, `agregar_extra`, `estado_cuenta`, `cobrar_efectivo`, `perdonar_deuda`.

**Pruebas:** habilitar un mes cuyo día 10 ya pasó pide confirmación ("Ese mes ya venció: quienes no paguen van a figurar con Debe. ¿Habilitarlo igual?") antes de llamar a la base; habilitar muestra cuántos cargos se crearon; el extra aparece en la lista del mes; cobrar con dos casillas llama a `cobrar_efectivo` con esos ids y muestra el total; perdonar sin motivo no deja confirmar; errores de la base se muestran con `mensajeDeError`.

### Tarea 5 · Historial de pagos (pantalla)

**Archivos:** `src/app/comision/pagos.tsx`, enlace en `src/app/comision/_layout.tsx`, `tests/comision-pagos.test.tsx`.

**Consume:** `historial_pagos`.

**Pruebas:** filtros de medio y quién cobró llaman a la función con esos valores; muestra cada pago con sus conceptos y el total de lo filtrado.

### Tarea 6 · Carnet de la familia: "Al día" / "Debe"

**Archivos:** `src/components/Carnet.tsx` (estado como tarjeta de árbitro: verde "Al día", amarilla "Debe"), `src/app/familia/index.tsx` (al tocar un carnet, detalle de lo que debe con cada concepto y monto, y total), `tests/familia-inicio.test.tsx`, `tests/carnet.test.tsx`.

**Consume:** `mis_chicos().debe/deuda`, `estado_cuenta`.

**Pruebas:** "Debe" con tarjeta amarilla cuando `debe`; el detalle lista la cuota y el extra por separado con su concepto; el vinculado no responsable no ve botón de pagar (el botón de pagar llega con S2-3: hoy no existe para nadie).

### Tarea 7 · Panel del store

**Archivos:** `src/app/store/_layout.tsx` (guardia de rol store, sin `DosPasos`), `src/app/store/index.tsx` (buscador y lista "Debe"/"Al día" con DNI tapado, filtro Todos/Deben/Al día), `src/app/store/socio/[id].tsx` (qué debe y "Cobrar en efectivo"), `src/app/store/pagos.tsx` (historial; reusar el componente de la Tarea 5 moviéndolo a `src/components/`), `src/lib/rutas.ts` (a dónde va cada rol al entrar), pruebas en `tests/store-*.test.tsx`.

**Consume:** `estado_socios`, `estado_cuenta`, `cobrar_efectivo`, `historial_pagos`.

**Pruebas:** sin rol store redirige; no pide dos pasos; la lista muestra "Debe"/"Al día" y DNI tapado; cobrar llama a `cobrar_efectivo`; no hay botones de perdonar, habilitar meses ni aprobar (prueba 29).

### Cierre

- Actualizar SEGURIDAD.md (regla 4: store ve quién debe y cómo se pagó, con DNI tapado; extra D: store sin dos pasos, por decisión de Lucio).

- Revisión de toda la rama (reviewer con el modelo más capaz) contra el PRD y SEGURIDAD.md.
- Capturas en Chrome sin pantalla del carnet con "Debe" y del cobro en efectivo.
- `npm run lint`, `npm run typecheck`, `npm test`.
- Aplicar migraciones en `talleres-dev` y publicar solo después del "aprobado" de Lucio.
