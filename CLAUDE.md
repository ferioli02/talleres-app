# Talleres · instrucciones para Claude y sus agentes

App del club Talleres Ferrocarril Provincial (cuotas, padrón, store, sponsors). Expo + Supabase. Ver también AGENTS.md (reglas de Expo).

Las fuentes de verdad son los documentos del Project de claude.ai "app talleres": PRD.md, BACKLOG.md, REGLAS.md, SEGURIDAD.md y CALENDARIO.md. Si una tarea contradice el PRD, frenar y avisar.

## Reglas que no se negocian

- **Nada se commitea sin el "aprobado" de Lucio.** Commits a nombre de Lucio con Claude como coautor.
- **Secretos:** nunca en la app. En la app solo van variables `EXPO_PUBLIC_` públicas (URL y clave publishable de Supabase). Mercado Pago y `service_role` solo en el servidor (Edge Functions).
- **RLS activado en todas las tablas**, con políticas por rol (familia, profesor, store, comisión, admin) y pruebas que demuestren que una familia no ve datos de otra. El registro de actividad no se edita ni se borra.
- **Campos sensibles se definen en el servidor:** rol, responsable, tipo y monto de cuota, estado de pago, stock, precio, número de socio, quién cobró.
- **Validar todo lo que entra en el servidor.** No mostrar HTML que venga del usuario. Neutralizar fórmulas en Excel exportados.
- **Errores:** mensaje claro para el usuario, detalle solo en logs del servidor. Los logs no guardan DNI, contraseñas ni tokens.
- **Diseño:** que no parezca hecho con IA (skill frontend-design). Nada de tarjetas redondeadas iguales con sombra gris, etiquetas en MAYÚSCULAS, flechitas "→" ni degradés de adorno.
- **Textos de la app en castellano rioplatense, simples:** "Pagar cuota", no "Procesar pago". Errores que dicen qué pasó y cómo seguir, sin pedir disculpas.
- **Código mínimo: no rellenar el código con líneas que no tienen sentido.** Solo lo que pide la tarea: nada "por las dudas", ni plantillas enteras copiadas, ni librerías para algo que se resuelve en pocas líneas. Antes de agregar un archivo o una dependencia, preguntarse si hace falta hoy. Lo que deja de usarse se borra.
- **Pruebas primero** (TDD). Antes de dar una tarea por terminada: `npm run lint`, `npm run typecheck`, `npm test`.

## Comandos

```bash
npm run web        # abrir la app en el navegador
npm test           # pruebas
npm run lint       # estilo del código
npm run typecheck  # tipos
```

Para instalar paquetes usar `npx expo install <paquete>`; si la red no lo permite, `npm install` con la versión compatible con el SDK de `package.json`.
