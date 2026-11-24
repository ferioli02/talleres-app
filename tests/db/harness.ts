/// <reference types="node" />
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const migraciones = join(__dirname, '../../supabase/migrations');

export async function nuevaBase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'));
  for (const archivo of readdirSync(migraciones).sort()) {
    await db.exec(readFileSync(join(migraciones, archivo), 'utf8'));
  }
  return db;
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
