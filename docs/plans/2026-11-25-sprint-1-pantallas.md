# Sprint 1 · Pantallas y demo web — Plan técnico

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Las pantallas del sprint 1 sobre la base de datos ya hecha, primero para la web, para la demo de la reunión de comisión.

**Architecture:** Expo Router en `src/app` con un grupo por rol: `(entrar)`, `(familia)`, `(comision)`, `(admin)`. Toda lectura usa el cliente de Supabase con RLS; toda escritura llama a las funciones de la base (`supabase.rpc`). Lógica pura (rutas por rol, armado de filas del Excel, neutralizar fórmulas, mensajes de error) en `src/lib` con pruebas; pantallas con una prueba de render cada una.

**Tech Stack:** Expo SDK 58, Expo Router, `@supabase/supabase-js`, `@expo-google-fonts/archivo`, `read-excel-file`, `write-excel-file`, Jest + Testing Library.

**Spec:** PRD.md, SEGURIDAD.md (regla 9: sesión simple en la web), REGLAS.md y el plan de diseño aprobado (https://claude.ai/artifact/PdYPvbYkJkb3NE7ftzxRTH). Funciones de la base: `supabase/migrations/*.sql`.

## Global Constraints

- Colores: verde Talleres `#275D29` (botones, carnet), verde noche `#173B19` (todos los textos), blanco `#FFFFFF` (fondo), cal `#EEF2EC` (zonas de apoyo), amarilla `#F2C200` (solo "debe" o "datos no coinciden"), línea `#C9D3C6`. Letra Archivo (400, 700, 800). Nada de tarjetas redondeadas iguales con sombra, MAYÚSCULAS, "→", degradés ni animaciones de entrada. El carnet es el único elemento llamativo: franja blanca diagonal con el número de socio encima.
- Escudo: `assets/images/escudo.png` (lo agrega la Tarea 6).
- Textos en castellano rioplatense, simples, verbos claros ("Agregar chico", "Aprobar", "Rechazar"). Los errores de la base se muestran tal cual llegan en `error.message` (ya están escritos para el usuario); un error sin mensaje propio muestra "No se pudo completar. Probá de nuevo en un rato."
- Nunca mostrar HTML que venga de un usuario. Nunca guardar contraseñas ni DNI en el almacenamiento del navegador ni en logs (`console.log` prohibido en `src/`).
- Sesión web: `persistSession: true` con el almacenamiento por defecto de Supabase (SEGURIDAD regla 9). En celular la sesión se resuelve en el sprint de las apps: por ahora no se guarda.
- Accesible: `accessibilityRole`/`accessibilityLabel` en botones y campos; contraste 4.5:1; objetivos táctiles de 44 px.
- La web funciona desde 360 px de ancho; la comisión se piensa para compu (menú lateral que se apila en celular).
- Código mínimo. Dependencias nuevas solo las del Tech Stack. Sin librerías de formularios ni de estado.
- `npm run lint`, `npm run typecheck`, `npm test` antes de terminar cada tarea. **Sin commits**: los cambios quedan sin stagear para que el controlador los revise.

## Review Focus

- Un usuario sin el rol entra escribiendo la URL de una pantalla de comisión o admin: ve "No tenés permiso" y la base igual le rechaza todo.
- Errores de red o de la base en cada formulario: se muestra el mensaje, el botón vuelve a estar disponible y no se pierde lo escrito.
- Un Excel con celdas vacías, fechas como número de Excel, DNI con puntos o columnas en otro orden.
- Un nombre exportado que empieza con `=`, `+`, `-` o `@`.
- Doble clic en "Aprobar", "Agregar chico" o "Confirmar importación": una sola llamada.

---

### Task 6: Base de la app, entrar y registrarse

**Files:** `src/app/_layout.tsx`, `src/app/index.tsx` (redirige según sesión y rol), `src/app/(entrar)/entrar.tsx`, `src/app/(entrar)/registro.tsx`, `src/lib/tema.ts`, `src/lib/supabase.ts`, `src/lib/sesion.tsx`, `src/lib/rutas.ts`, `src/components/Boton.tsx`, `src/components/Campo.tsx`, `src/components/Encabezado.tsx`, `supabase/migrations/20261125000008_reglamento.sql`, `assets/images/escudo.png`, pruebas en `tests/`.

**Interfaces (produce):**
- `tema.ts`: `colores` (`verde`, `verdeNoche`, `blanco`, `cal`, `amarilla`, `linea`) y `letra` (`normal`, `negrita`, `extra` con los nombres de fuente cargados).
- `sesion.tsx`: `<SesionProvider>` y `useSesion(): { cargando: boolean; usuarioId: string | null; nombre: string | null; roles: ('admin'|'comision'|'store'|'profe')[]; aceptoReglamento: boolean; salir(): Promise<void>; refrescar(): Promise<void> }` (roles y perfil se leen de las tablas `roles` y `perfiles` con RLS).
- `rutas.ts`: `inicioSegunRoles(roles): '/(admin)' | '/(comision)' | '/(familia)'` (admin > comisión > familia; store y profe van a familia por ahora) — con prueba.
- Componentes: `Boton({ texto, onPress, variante?: 'principal' | 'secundario', cargando? })` (deshabilitado mientras `cargando`), `Campo({ etiqueta, valor, alCambiar, tipo?: 'texto' | 'mail' | 'clave' | 'numero', error? })`, `Encabezado({ titulo })` con el escudo.
- Migración 008: `aceptar_reglamento() returns void` (security definer, `search_path = public`, usuario activo, pone `acepto_reglamento_en = now()` en su propio perfil, anota `reglamento_aceptado`), `grant execute` a `authenticated`; prueba en `tests/db/`.
- Registro: nombre, mail, contraseña (mínimo 8), casilla "Acepto el reglamento del club y el aviso de uso de datos" obligatoria (los textos todavía no existen: enlace a una pantalla con "[REGLAMENTO DEL CLUB]" y "[AVISO DE USO DE DATOS]"). Llama a `supabase.auth.signUp` con `data.nombre` y después a `aceptar_reglamento`. Si el proyecto pide confirmar el mail, muestra "Te mandamos un mail para confirmar tu cuenta."
- Entrar: mail y contraseña; "¿Olvidaste tu contraseña?" llama a `resetPasswordForEmail`. Google queda para después (no mostrar el botón).
- Si la sesión existe y `aceptoReglamento` es false, se muestra la pantalla de aceptar antes que nada.

- [ ] Pruebas: `inicioSegunRoles` (4 casos), render de entrar y registro (campos y botones con su texto), `Boton` deshabilitado mientras carga, migración 008 (acepta el propio, bloqueado no puede, anon no puede) → fallan.
- [ ] Implementar → pasan → lint, typecheck, test.

### Task 7: Familia: inicio, carnet y agregar chico

**Files:** `src/app/(familia)/_layout.tsx`, `src/app/(familia)/index.tsx`, `src/app/(familia)/agregar.tsx`, `src/components/Carnet.tsx`, pruebas.

**Interfaces:** consume `useSesion`, `colores`, `letra`, `Boton`, `Campo`, `Encabezado`, y las funciones `mis_chicos()` y `cargar_chico(p_dni, p_nombre, p_apellido, p_fecha_nacimiento)`.
- `Carnet({ nombre, apellido, categoria, numeroSocio })`: carnet del plan de diseño (verde, franja blanca diagonal con "Socio" y el número). Sin tarjeta de estado de cuota (llega en el sprint 2).
- Inicio: "Hola, {nombre}", un carnet por chico aprobado (ordenados como los devuelve `mis_chicos`), y debajo la lista "Tus chicos" con los pendientes ("Pendiente de aprobación"; si `nombre` es null, "Chico pendiente de revisión"). Si no hay chicos: "Todavía no cargaste a ningún chico." y el botón "Agregar chico". Muestra el monto de la cuota si existe.
- Agregar chico: DNI (solo números, sin puntos: se limpian los puntos y espacios antes de enviar), nombre, apellido, fecha de nacimiento (tres campos día/mes/año numéricos, se arma `AAAA-MM-DD`). Respuesta `aprobado` → "Listo, ya está en tu cuenta."; `pendiente` → "Lo cargamos. La comisión lo revisa y te avisamos." y vuelve al inicio.
- [ ] Pruebas: armado de fecha y limpieza del DNI (función pura), render del carnet con número de socio, inicio vacío, inicio con un aprobado y un pendiente sin nombre (mock de `supabase.rpc`) → fallan → implementar → pasan.

### Task 8: Comisión: pendientes, tipos de cuota y padrón

**Files:** `src/app/(comision)/_layout.tsx` (menú lateral del plan de diseño: Pendientes, Padrón, Tipos de cuota; en el pie "Cerrar sesión"), `src/app/(comision)/index.tsx` (pendientes), `src/app/(comision)/padron.tsx`, `src/app/(comision)/chico/[id].tsx`, `src/app/(comision)/cuotas.tsx`, pruebas.

**Interfaces:** consume `pendientes()`, `aprobar_chico`, `aprobar_vinculo`, `rechazar_vinculo`, `cambiar_responsable`, `dar_de_baja`, `asignar_tipo_cuota`, `guardar_tipo_cuota`, `guardar_categoria`, y lectura con RLS de `chicos` (con `categorias(nombre)` y `tipos_cuota(nombre, monto)`), `vinculos`, `perfiles`.
- El layout verifica `es_comision` con los roles de `useSesion` (comisión o admin); si no, "No tenés permiso para ver esto."
- Pendientes: una fila por pendiente; chicos con selector de categoría y de tipo de cuota y botón "Aprobar"; adultos con "Aprobar" y "Rechazar" (confirmación). Si `datos_coinciden` es false: marca amarilla "Los datos no coinciden con el padrón".
- Padrón: buscador por apellido, nombre o número de socio (filtra en la app), tabla con socio, apellido y nombre, categoría, tipo de cuota, estado. Cada fila abre el detalle.
- Detalle del chico: datos, adultos vinculados (responsable marcado), "Hacer responsable" en un adulto aprobado, cambiar tipo de cuota, "Dar de baja" con confirmación.
- Tipos de cuota: lista con nombre, monto (formato `$ 12.345,00`) y activo; formulario para crear y editar. Categorías: lista y alta.
- [ ] Pruebas: formato de monto (función pura), render de pendientes con un chico y un adulto con datos que no coinciden, bloqueo de un usuario sin rol → fallan → implementar → pasan.

### Task 9: Padrón en Excel (web)

**Files:** `src/lib/excel.ts`, `src/app/(comision)/importar.tsx`, botón "Exportar a Excel" en `padron.tsx`, pruebas.

**Interfaces:**
- `neutralizar(valor: string): string` — si empieza con `=`, `+`, `-`, `@`, tab o retorno, antepone `'`.
- `filasDesdeExcel(filas: unknown[][]): { filas: FilaPadron[]; errores: string[] }` — primera fila son los encabezados (sin importar mayúsculas, acentos ni orden): DNI, Apellido, Nombre, Fecha de nacimiento, Categoría, Tipo de cuota, Número de socio. Fechas como `Date`, número de Excel o texto `DD/MM/AAAA` → `AAAA-MM-DD`. DNI sin puntos ni espacios. Falta una columna obligatoria → error "Falta la columna X." `FilaPadron` = el formato de `importar_padron`.
- Exportar: `exportar_padron()` → Excel con esas mismas columnas (todas las celdas de texto pasan por `neutralizar`), nombre `padron-talleres-AAAA-MM-DD.xlsx`.
- Importar: elegir archivo → `importar_padron(filas, false)` → resumen "N nuevos, M actualizados, K con errores" con la lista de errores por fila → "Confirmar importación" → `importar_padron(filas, true)`.
- [ ] Pruebas: `neutralizar` (6 casos), `filasDesdeExcel` (orden de columnas distinto, fecha número de Excel, fecha texto, DNI con puntos, columna faltante) → fallan → implementar → pasan.

### Task 10: Administrador y verificación en dos pasos

**Files:** `src/app/(admin)/_layout.tsx`, `src/app/(admin)/index.tsx`, `src/app/(admin)/dos-pasos.tsx`, pruebas.

**Interfaces:** consume `buscar_usuario`, `asignar_rol`, `quitar_rol`, `bloquear_usuario` y `supabase.auth.mfa` (`listFactors`, `enroll({ factorType: 'totp' })`, `challenge`, `verify`, `getAuthenticatorAssuranceLevel`).
- El layout exige rol admin. Si el nivel actual no es `aal2`: si no hay factor, pantalla para activarlo (QR + código de 6 números); si hay, pide el código. Recién después muestra el panel.
- Panel: buscar por mail exacto; muestra nombre, roles (casillas comisión, store, profe, admin) y "Bloquear"/"Desbloquear" con confirmación. El admin también puede entrar a la parte de comisión.
- [ ] Pruebas: render del pedido de código cuando el nivel es `aal1` (mock), render del panel con un resultado → fallan → implementar → pasan.

### Task 11: Demo web

- Datos de prueba en `talleres-dev` (nombres inventados, DNI de prueba que no pueden ser reales, por ejemplo con prefijo 99): categorías, tipos de cuota y unos 20 chicos, cargados con `importar_padron` desde un Excel de ejemplo en `docs/demo/padron-demo.xlsx`.
- Publicación: se decide con Lucio dónde se publica la web (con los encabezados de la regla 15).
