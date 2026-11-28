/// <reference types="node" />
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const migraciones = join(__dirname, '../../supabase/migrations');

// Con antesDe, se frena antes de esa migración (para probar cómo migra datos que ya existen).
export async function nuevaBase(antesDe?: string): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'));
  await aplicarMigraciones(db, '', antesDe);
  return db;
}

export async function aplicarMigraciones(db: PGlite, desde: string, antesDe = '\uffff') {
  for (const archivo of readdirSync(migraciones).sort()) {
    if (archivo >= desde && archivo < antesDe) await db.exec(readFileSync(join(migraciones, archivo), 'utf8'));
  }
}

export async function crearUsuario(
  db: PGlite,
  { email, nombre, roles = [] }: { email: string; nombre?: string; roles?: string[] },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [email, nombre ? { nombre } : {}],
  );
  const id = rows[0].id;
  for (const rol of roles) {
    await db.query('insert into roles (usuario_id, rol) values ($1, $2)', [id, rol]);
  }
  return id;
}

export async function como<T>(db: PGlite, usuarioId: string | null, sql: string, params: unknown[] = [], aal = 'aal1'): Promise<T[]> {
  return db.transaction(async (tx) => {
    // "set local" y set_config(..., true) se deshacen al cerrar la transacción: vuelve a superusuario.
    await tx.exec(`set local role ${usuarioId ? 'authenticated' : 'anon'}`);
    if (usuarioId) {
      const claims = JSON.stringify({ sub: usuarioId, role: 'authenticated', aal });
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    }
    const { rows } = await tx.query<T>(sql, params);
    return rows;
  });
}

// Como la clave del servidor (service_role), sin usuario: así llaman las Edge Functions.
export async function comoServidor<T>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role service_role');
    const { rows } = await tx.query<T>(sql, params);
    return rows;
  });
}

// Como superusuario: DNI y fecha se guardan cifrados con las mismas funciones que usa la base.
export async function insertarChico(
  db: PGlite,
  dni: string,
  { nombre = 'Juan', apellido = 'Pérez', fecha = '2015-03-01', estado = 'activo', socio = null as number | null } = {},
): Promise<{ id: string; numero_socio: number }> {
  const { rows } = await db.query<{ id: string; numero_socio: number }>(
    `insert into chicos (dni_cifrado, dni_huella, dni_final, nombre, apellido, fecha_cifrada, estado, numero_socio)
     values (cifrar($1), huella_dni($1), right($1, 3), $2, $3, cifrar($4), $5, coalesce($6::int, nextval('numero_socio_seq')))
     returning id, numero_socio`,
    [dni, nombre, apellido, fecha, estado, socio],
  );
  return rows[0];
}
