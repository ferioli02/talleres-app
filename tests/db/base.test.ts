import type { PGlite } from '@electric-sql/pglite';

import { como, crearUsuario, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

async function nuevoChico(dni: string, estado = 'activo') {
  const { rows } = await db.query<{ id: string; numero_socio: number }>(
    `insert into chicos (dni, nombre, apellido, fecha_nacimiento, estado)
     values ($1, 'Juan', 'Pérez', '2015-03-01', $2) returning id, numero_socio`,
    [dni, estado],
  );
  return rows[0];
}

async function vincular(adulto: string, chico: string, estado: string, esResponsable = false) {
  await db.query('insert into vinculos (adulto_id, chico_id, estado, es_responsable) values ($1, $2, $3, $4)', [
    adulto,
    chico,
    estado,
    esResponsable,
  ]);
}

async function nuevaActividad() {
  const { rows } = await db.query<{ id: number }>(`insert into actividad (tipo) values ('prueba') returning id`);
  return rows[0].id;
}

it('anon no puede leer chicos ni perfiles', async () => {
  await expect(como(db, null, 'select * from chicos')).rejects.toThrow(/permission denied/);
  await expect(como(db, null, 'select * from perfiles')).rejects.toThrow(/permission denied/);
});

it('una familia no ve los chicos de otra', async () => {
  const a = await crearUsuario(db, { email: 'a@test.com' });
  const b = await crearUsuario(db, { email: 'b@test.com' });
  const chico = await nuevoChico('22222222');
  await vincular(a, chico.id, 'aprobado');
  expect(await como(db, b, 'select id from chicos where id = $1', [chico.id])).toEqual([]);
  expect(await como(db, a, 'select id from chicos where id = $1', [chico.id])).toEqual([{ id: chico.id }]);
});

it('una familia no ve perfiles ni vínculos de otra', async () => {
  const a = await crearUsuario(db, { email: 'fa@test.com' });
  const b = await crearUsuario(db, { email: 'fb@test.com' });
  const chico = await nuevoChico('12121212');
  await vincular(a, chico.id, 'aprobado');
  expect(await como(db, b, 'select id from perfiles where id = $1', [a])).toEqual([]);
  expect(await como(db, b, 'select chico_id from vinculos where adulto_id = $1', [a])).toEqual([]);
  expect(await como(db, a, 'select id from perfiles where id = $1', [a])).toEqual([{ id: a }]);
  expect(await como(db, a, 'select chico_id from vinculos where adulto_id = $1', [a])).toEqual([
    { chico_id: chico.id },
  ]);
});

it('el responsable ve a su chico pendiente', async () => {
  const a = await crearUsuario(db, { email: 'pend@test.com' });
  const chico = await nuevoChico('13131313', 'pendiente');
  await vincular(a, chico.id, 'pendiente', true);
  expect(await como(db, a, 'select id from chicos where id = $1', [chico.id])).toEqual([{ id: chico.id }]);
});

it('un segundo adulto pendiente no ve al chico', async () => {
  const resp = await crearUsuario(db, { email: 'resp@test.com' });
  const otro = await crearUsuario(db, { email: 'otro@test.com' });
  const chico = await nuevoChico('14141414');
  await vincular(resp, chico.id, 'aprobado', true);
  await vincular(otro, chico.id, 'pendiente');
  expect(await como(db, otro, 'select id from chicos where id = $1', [chico.id])).toEqual([]);
});

it('nadie escribe tablas directo', async () => {
  const c = await crearUsuario(db, { email: 'comision@test.com', roles: ['comision'] });
  await expect(
    como(db, c, `insert into chicos (dni, nombre, apellido, fecha_nacimiento) values ('33333333', 'A', 'B', '2015-01-01')`),
  ).rejects.toThrow(/permission denied/);
  await expect(como(db, c, `update roles set rol = 'admin'`)).rejects.toThrow(/permission denied/);
  await expect(como(db, c, 'delete from vinculos')).rejects.toThrow(/permission denied/);
});

it('authenticated no puede llamar a registrar_actividad', async () => {
  const c = await crearUsuario(db, { email: 'registra@test.com', roles: ['comision'] });
  await expect(como(db, c, `select registrar_actividad('x', '{}')`)).rejects.toThrow(
    /permission denied for function registrar_actividad/,
  );
});

it('actividad no se edita ni se borra', async () => {
  const admin = await crearUsuario(db, { email: 'admin@test.com', roles: ['admin'] });
  const c = await crearUsuario(db, { email: 'comision2@test.com', roles: ['comision'] });
  const familia = await crearUsuario(db, { email: 'familia@test.com' });
  const id = await nuevaActividad();
  await expect(como(db, admin, `update actividad set tipo = 'x' where id = $1`, [id])).rejects.toThrow(
    /permission denied/,
  );
  await expect(como(db, admin, 'delete from actividad where id = $1', [id])).rejects.toThrow(/permission denied/);
  expect(await como(db, c, 'select id from actividad where id = $1', [id], 'aal2')).toEqual([{ id }]);
  expect(await como(db, familia, 'select id from actividad where id = $1', [id])).toEqual([]);
  for (const sql of [`update actividad set tipo = 'x'`, 'delete from actividad', 'truncate actividad']) {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        await tx.exec(sql);
      }),
    ).rejects.toThrow(/permission denied/);
  }
});

it('actividad no se edita ni se borra ni como superusuario', async () => {
  const id = await nuevaActividad();
  await expect(db.query(`update actividad set tipo = 'x' where id = $1`, [id])).rejects.toThrow(/no se puede/);
  await expect(db.query('delete from actividad where id = $1', [id])).rejects.toThrow(/no se puede/);
  await expect(db.exec('truncate actividad')).rejects.toThrow(/no se puede/);
});

it('un usuario bloqueado pierde sus roles', async () => {
  const c = await crearUsuario(db, { email: 'bloqueado@test.com', roles: ['comision'] });
  await db.query('update perfiles set bloqueado = true where id = $1', [c]);
  expect(await como(db, c, 'select es_comision() as si')).toEqual([{ si: false }]);
});

it('un usuario bloqueado no ve nada propio', async () => {
  const a = await crearUsuario(db, { email: 'bloq-familia@test.com', roles: ['profe'] });
  const chico = await nuevoChico('15151515');
  await vincular(a, chico.id, 'aprobado', true);
  await db.query('update perfiles set bloqueado = true where id = $1', [a]);
  expect(await como(db, a, 'select id from chicos where id = $1', [chico.id])).toEqual([]);
  expect(await como(db, a, 'select chico_id from vinculos where adulto_id = $1', [a])).toEqual([]);
  expect(await como(db, a, 'select id from perfiles where id = $1', [a])).toEqual([]);
  expect(await como(db, a, 'select rol from roles where usuario_id = $1', [a])).toEqual([]);
});

it('número de socio correlativo', async () => {
  const uno = await nuevoChico('44444444');
  const dos = await nuevoChico('55555555');
  expect(dos.numero_socio).toBe(uno.numero_socio + 1);
});

it('un solo responsable por chico', async () => {
  const a = await crearUsuario(db, { email: 'resp1@test.com' });
  const b = await crearUsuario(db, { email: 'resp2@test.com' });
  const chico = await nuevoChico('66666666');
  await vincular(a, chico.id, 'pendiente', true);
  await expect(vincular(b, chico.id, 'pendiente', true)).rejects.toThrow(/vinculos_un_responsable/);
});

it('borrar un adulto borra sus roles y vínculos, no sus chicos', async () => {
  const a = await crearUsuario(db, { email: 'borrado@test.com', roles: ['profe'] });
  const chico = await nuevoChico('77777777');
  await vincular(a, chico.id, 'pendiente');
  await db.query('delete from auth.users where id = $1', [a]);
  const { rows } = await db.query(
    `select (select count(*) from roles where usuario_id = $1)::int as roles,
            (select count(*) from vinculos where adulto_id = $1)::int as vinculos,
            (select count(*) from chicos where id = $2)::int as chicos`,
    [a, chico.id],
  );
  expect(rows[0]).toEqual({ roles: 0, vinculos: 0, chicos: 1 });
});

it('perfil automático', async () => {
  const id = await crearUsuario(db, { email: 'mariana@test.com', nombre: 'Mariana' });
  const { rows } = await db.query<{ nombre: string }>('select nombre from perfiles where id = $1', [id]);
  expect(rows[0].nombre).toBe('Mariana');
});

it('perfil automático sin nombre ni email', async () => {
  const { rows } = await db.query<{ id: string }>('insert into auth.users (email) values (null) returning id');
  const { rows: perfiles } = await db.query<{ nombre: string }>('select nombre from perfiles where id = $1', [
    rows[0].id,
  ]);
  expect(perfiles).toEqual([{ nombre: 'Sin nombre' }]);
});

it('las tablas, secuencias y funciones nuevas arrancan cerradas', async () => {
  await db.exec(`
    create table despues (id int);
    create sequence despues_seq;
    create function despues_fn() returns int language sql as 'select 1';
  `);
  for (const rol of ['anon', 'authenticated']) {
    const { rows } = await db.query<{ tabla: boolean; secuencia: boolean; funcion: boolean }>(
      `select has_table_privilege($1, 'despues', 'select, insert, update, delete, truncate, references, trigger') as tabla,
              has_sequence_privilege($1, 'despues_seq', 'usage, select, update') as secuencia,
              has_function_privilege($1, 'despues_fn()', 'execute') as funcion`,
      [rol],
    );
    expect(rows[0]).toEqual({ tabla: false, secuencia: false, funcion: false });
  }
  const u = await crearUsuario(db, { email: 'despues@test.com' });
  await expect(como(db, u, 'select despues_fn()')).rejects.toThrow(/permission denied/);
  await expect(como(db, null, 'select despues_fn()')).rejects.toThrow(/permission denied/);
});

it('chicos tiene índices por categoría y tipo de cuota', async () => {
  const { rows } = await db.query<{ indexdef: string }>(`select indexdef from pg_indexes where tablename = 'chicos'`);
  const defs = rows.map((r) => r.indexdef).join('\n');
  expect(defs).toMatch(/\(categoria_id\)/);
  expect(defs).toMatch(/\(tipo_cuota_id\)/);
});
