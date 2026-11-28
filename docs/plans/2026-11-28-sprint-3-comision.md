# Sprint 3 · Comisión: resumen, morosidad, reportes, reglamento, emergencias y actividad · Plan

> **Para agentes:** TDD. Sin commits (los aprueba Lucio). Sin tocar Supabase real.

**Objetivo:** que la comisión vea en una pantalla cómo viene la cobranza del mes, quién debe y desde cuándo, baje reportes, edite el reglamento y los datos de emergencia, y revise el registro de actividad. Las familias leen el reglamento vigente y la pantalla de emergencias.

**Spec:** PRD.md (Comisión: resumen, morosidad, reportes, reglamento, registro de actividad; Emergencias; pruebas 14, 17, 18 y 19). SEGURIDAD.md (reglas 4, 13 y 19; el registro de actividad no se edita ni se borra; textos libres se muestran como texto).

**Fuera de este sprint:** aviso por **mail** al cambiar el reglamento (espera el servicio de mails, S2-7: queda el aviso dentro de la app). Partes del resumen de tanda 2 (pedidos, entradas, canjes, asistencia).

## Restricciones globales

- Construir sobre lo que ya está en staging: migraciones 016-019 (cuotas, pagos, estado de cuenta, Mercado Pago si ya está) y pantallas de comisión/store. Migraciones nuevas desde el número siguiente al último que exista.
- Todo lo de este sprint es solo comisión (`es_comision()`, aal2), salvo: reglamento vigente y emergencias (cualquier usuario con sesión), y el resumen y la morosidad, que también ve el store (`es_store()`), porque reemplazan su Excel.
- "Mes" del resumen = el mes calendario actual en Argentina (`America/Argentina/Buenos_Aires`).
- Montos con `formatearMonto`; Excel con `src/lib/excel.ts` (neutraliza fórmulas); PDF **sin dependencias nuevas**: una vista para imprimir y `window.print()` en la web ("Imprimir o guardar en PDF").
- Textos rioplatenses simples. Código mínimo. Diseño según CLAUDE.md.

## Review focus

1. Resumen con un mes sin habilitar o sin pagos → ceros, no errores.
2. Un cargo perdonado no cuenta como deuda ni como cobrado; un pago `a_devolver` no suma al cobrado del mes.
3. Morosidad: un socio con la cuota de un mes y un extra del mismo mes vencidos debe **1 mes**, no 2.
4. Reglamento: la comisión publica versión nueva → la familia que había aceptado la anterior ve el aviso "El reglamento cambió" y puede leerla, sin tener que volver a aceptar.
5. Registro de actividad: filtros por persona y tipo; nadie puede borrar ni editar (ya lo garantiza la base: probar que la pantalla no ofrece nada de eso).

---

### Tarea 1 · Resumen de cobranza y morosidad (base)

**Produce:**
- `resumen_cobranza(p_mes date default null)` (comisión o store) → una fila: `esperado` (suma de cargos del mes, sin perdonados), `cobrado` (suma de pagos del mes que no son `a_devolver`), `cobrado_efectivo`, `cobrado_mp`, `cobrado_store`, `socios_deben` (con algún cargo vencido pendiente), `pendientes_aprobacion` (lo que hoy cuenta `pendientes()`, solo para comisión; para el store, 0).
- `morosidad()` (comisión o store) → filas `(meses_adeudados text ('1','2','3+'), socios int, total numeric)`: por socio, cantidad de **meses distintos** con algún cargo pendiente vencido; total = suma de esos cargos.
- `morosos(p_grupo text default null)` (comisión o store) → `(chico_id, numero_socio, apellido, nombre, categoria, meses int, total numeric, desde date)` para el reporte, orden por meses desc.

**Pruebas:** las del Review focus 1-3; store puede, familia no; comisión aal1 no.

### Tarea 2 · Reglamento editable y datos del club (base)

**Produce:**
- `reglamentos (version int identity pk, texto text check (1..20000), creado_por uuid, creado_en timestamptz)`. Solo se agregan filas (trigger o sin grants de update/delete, como `actividad`).
- `publicar_reglamento(p_texto text) returns int` (comisión): agrega versión; anota `reglamento_publicado`.
- `reglamento_vigente()` (cualquiera con sesión, también anon para la pantalla previa al registro) → `(version, texto, creado_en, cambio_desde_que_acepte boolean)` — el booleano es verdadero si el usuario aceptó antes de la última versión.
- `perfiles` suma `vio_reglamento_version int`; `marcar_reglamento_visto()` lo actualiza (para que el aviso desaparezca).
- `club_datos (clave text pk check in ('cobertura_medica','telefono_cobertura','contacto_seguro','whatsapp_club'), valor text check (largo <= 300))`; `guardar_dato_club(p_clave, p_valor)` (comisión, anota); `datos_club()` (cualquiera, incluso anon: el WhatsApp va en la página pública).

**Pruebas:** append-only (update/delete fallan para todos); vigente = última; aviso verdadero para quien aceptó antes; anon lee vigente y datos; familia no publica ni guarda datos.

### Tarea 3 · Registro de actividad (base)

**Produce:** `ver_actividad(p_persona uuid default null, p_tipo text default null, p_desde date default null, p_hasta date default null, p_limite int default 200)` (comisión) → `(id, fecha, persona text (mail del actor o 'Sistema'), tipo, detalle jsonb)`, orden fecha desc; y `tipos_actividad()` → lista distinta para el filtro. El detalle nunca trae DNI (verificá que ningún `registrar_actividad` existente lo meta; si alguno lo hace, avisalo en el informe).

**Pruebas:** filtros; límite máximo 1000; familia y store no.

### Tarea 4 · Pantallas de comisión y store

- `src/app/comision/index.tsx`: arriba el **resumen del mes** (esperado, cobrado, por medio, cobró el store, cuántos deben) y la **morosidad** (1, 2, 3+ meses con socios y total); se actualiza al volver a la pantalla, después de cobrar y cada 30 segundos mientras está abierta. Debajo, lo que ya había (pendientes de aprobación).
- `src/app/comision/reportes.tsx`: "Reporte de tesorería" (pagos del mes elegido, con conceptos y totales por medio) y "Reporte de morosidad" (`morosos`), cada uno en **Excel** y **Imprimir o guardar en PDF**.
- `src/app/comision/reglamento.tsx`: texto vigente, editor y "Publicar versión nueva" con confirmación; versiones anteriores listadas (fecha y quién).
- `src/app/comision/datos.tsx` (o dentro de reglamento): editar los datos del club (cobertura médica, teléfono, contacto del seguro, WhatsApp).
- `src/app/comision/actividad.tsx`: tabla con filtros (persona, tipo, fechas), con una línea legible por tipo (por ejemplo "Store cobró Cuota marzo 2027 de Pérez, Juan · $ 15.000,00"); sin acciones de borrar/editar.
- Store: su pantalla Cuotas suma arriba el mismo resumen y morosidad (sin pendientes de aprobación).
- Menú de comisión: Pendientes (inicio con resumen), Padrón, Cuotas, Pagos, Reportes, Reglamento, Actividad.

**Pruebas:** cada pantalla con supabase simulado: datos, vacío, error; el resumen se recarga al cobrar; Excel llama a `write-excel-file` con las columnas esperadas; publicar pide confirmación.

### Tarea 5 · Familia: reglamento y emergencias

- `src/app/(entrar)/reglamento.tsx` muestra `reglamento_vigente()` (y el aviso de datos sigue como texto del club: si no hay, "El club todavía no cargó el reglamento.").
- En el inicio de la familia, si `cambio_desde_que_acepte`, un aviso "El reglamento cambió. Leelo acá." que lleva al reglamento y llama `marcar_reglamento_visto()`.
- `src/app/familia/emergencias.tsx`: 107, 911 (tocables con `tel:`), cobertura médica, teléfono de la cobertura y contacto del seguro desde `datos_club()`; si falta un dato, no se muestra esa línea. Enlace visible desde el inicio de la familia.

**Pruebas:** aviso aparece/desaparece; teléfonos con `tel:`; datos faltantes no rompen.

### Cierre

Revisión de toda la rama con el modelo más capaz; capturas en Chrome sin pantalla del resumen, reportes (vista para imprimir), reglamento y emergencias; lint, typecheck y test.
