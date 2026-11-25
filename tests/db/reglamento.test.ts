import type { PGlite } from '@electric-sql/pglite';

import { como, crearUsuario, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

async function acepto(usuario: string) {
  const { rows } = await db.query<{ acepto_reglamento_en: Date | null }>(
    'select acepto_reglamento_en from perfiles where id = $1',
    [usuario],
  );
  return rows[0].acepto_reglamento_en;
}

it('aceptar el reglamento marca el propio perfil y deja registro', async () => {
  const yo = await crearUsuario(db, { email: 'r1@test.com' });
  const otro = await crearUsuario(db, { email: 'r2@test.com' });
  expect(await acepto(yo)).toBeNull();
  await como(db, yo, 'select aceptar_reglamento()');
  expect(await acepto(yo)).not.toBeNull();
  expect(await acepto(otro)).toBeNull();
  const { rows } = await db.query('select tipo from actividad where actor_id = $1', [yo]);
  expect(rows).toEqual([{ tipo: 'reglamento_aceptado' }]);
});

it('un usuario bloqueado no puede aceptar', async () => {
  const yo = await crearUsuario(db, { email: 'r3@test.com' });
  await db.query('update perfiles set bloqueado = true where id = $1', [yo]);
  await expect(como(db, yo, 'select aceptar_reglamento()')).rejects.toThrow(/No tenés permiso/);
  expect(await acepto(yo)).toBeNull();
});

it('anon no puede aceptar el reglamento', async () => {
  await expect(como(db, null, 'select aceptar_reglamento()')).rejects.toThrow(/permission denied/);
});

it('aceptar de nuevo no cambia la fecha ni repite el registro', async () => {
  const yo = await crearUsuario(db, { email: 'r4@test.com' });
  await como(db, yo, 'select aceptar_reglamento()');
  const primera = await acepto(yo);
  await como(db, yo, 'select aceptar_reglamento()');
  expect(await acepto(yo)).toEqual(primera);
  const { rows } = await db.query('select tipo from actividad where actor_id = $1', [yo]);
  expect(rows).toHaveLength(1);
});
