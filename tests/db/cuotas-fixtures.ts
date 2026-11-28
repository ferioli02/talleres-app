import type { PGlite } from '@electric-sql/pglite';

import { como as comoBase, crearUsuario, insertarChico } from './harness';

// Comisión y store de estas pruebas: la comisión entra con aal2 (el store no lo necesita).
export const como = <T>(db: PGlite, u: string | null, sql: string, params: unknown[] = [], aal = 'aal2') =>
  comoBase<T>(db, u, sql, params, aal);

export const SIN_PERMISO = 'No tenés permiso para hacer esto.';

// Meses de prueba: uno que vence en el futuro lejano y uno que ya venció.
export const FUTURO = '2099-03-01';
export const VENCIDO = '2000-03-01';

let n = 0;

export function usuario(db: PGlite, roles: string[] = []) {
  return crearUsuario(db, { email: `u${++n}@test.com`, roles });
}

export async function tipo(db: PGlite, monto: number) {
  const { rows } = await db.query<{ id: number }>('insert into tipos_cuota (nombre, monto) values ($1, $2) returning id', [
    `Tipo ${++n}`,
    monto,
  ]);
  return rows[0].id;
}

export async function categoria(db: PGlite) {
  const { rows } = await db.query<{ id: number }>('insert into categorias (nombre) values ($1) returning id', [`Cat ${++n}`]);
  return rows[0].id;
}

export async function socio(db: PGlite, tipoId: number | null = null, estado = 'activo') {
  const c = await insertarChico(db, String(60000000 + ++n), { estado });
  if (tipoId) await db.query('update chicos set tipo_cuota_id = $1 where id = $2', [tipoId, c.id]);
  return c.id;
}

export async function vincular(db: PGlite, adulto: string, chico: string, estado = 'aprobado', esResponsable = false) {
  await db.query('insert into vinculos (adulto_id, chico_id, estado, es_responsable) values ($1, $2, $3, $4)', [
    adulto,
    chico,
    estado,
    esResponsable,
  ]);
}

export async function cargos(db: PGlite, chico: string) {
  const { rows } = await db.query<{ id: string; concepto: string; monto: string; estado: string; vence: Date }>(
    'select id, concepto, monto, estado, vence from cargos where chico_id = $1 order by id',
    [chico],
  );
  return rows;
}

// Cada prueba arranca sin socios, meses ni cargos (las pruebas cuentan cargos de todos los socios activos).
export async function limpiar(db: PGlite) {
  await db.exec('truncate pago_cargos, pagos, cargos, extras, meses, vinculos, chicos cascade');
}

export async function actividad(db: PGlite, actor: string) {
  const { rows } = await db.query<{ tipo: string; detalle: Record<string, unknown> }>(
    'select tipo, detalle from actividad where actor_id = $1 order by id',
    [actor],
  );
  return rows;
}
