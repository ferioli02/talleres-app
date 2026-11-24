import type { PGlite } from '@electric-sql/pglite';

import { como, crearUsuario, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

type Resultado = { chico_id: string; estado: string };

async function nuevoChico(dni: string, estado = 'activo', fecha = '2015-03-01') {
  const { rows } = await db.query<{ id: string }>(
    `insert into chicos (dni, nombre, apellido, fecha_nacimiento, estado)
     values ($1, 'Juan', 'Pérez', $2, $3) returning id`,
    [dni, fecha, estado],
  );
  return rows[0].id;
}

async function vincular(adulto: string, chico: string, estado: string, esResponsable = false) {
  await db.query('insert into vinculos (adulto_id, chico_id, estado, es_responsable) values ($1, $2, $3, $4)', [
    adulto,
    chico,
    estado,
    esResponsable,
  ]);
}

async function cargar(usuario: string, dni: string, extra: unknown[] = [null, null, null]) {
  const rows = await como<{ r: Resultado }>(db, usuario, 'select cargar_chico($1, $2, $3, $4) as r', [
    dni,
    ...extra,
  ]);
  return rows[0].r;
}

async function vinculo(adulto: string, chico: string) {
  const { rows } = await db.query<{ estado: string; es_responsable: boolean }>(
    'select estado, es_responsable from vinculos where adulto_id = $1 and chico_id = $2',
    [adulto, chico],
  );
  return rows;
}

it('1. DNI inválido', async () => {
  const u = await crearUsuario(db, { email: 'f1@test.com' });
  for (const dni of ['123456', '123456789', '12.345.678', 'abcdefgh']) {
    await expect(cargar(u, dni)).rejects.toThrow('El DNI tiene que tener 7 u 8 números, sin puntos.');
  }
});

it('2. si ya tiene vínculo lo devuelve sin duplicar', async () => {
  const u = await crearUsuario(db, { email: 'f2@test.com' });
  const chico = await nuevoChico('20000002');
  await vincular(u, chico, 'aprobado', true);
  expect(await cargar(u, '20000002')).toEqual({ chico_id: chico, estado: 'aprobado' });
  expect(await vinculo(u, chico)).toHaveLength(1);
});

it('3. chico activo sin responsable: vínculo aprobado y responsable', async () => {
  const u = await crearUsuario(db, { email: 'f3@test.com' });
  const chico = await nuevoChico('20000003');
  expect(await cargar(u, '20000003')).toEqual({ chico_id: chico, estado: 'aprobado' });
  expect(await vinculo(u, chico)).toEqual([{ estado: 'aprobado', es_responsable: true }]);
});

it('4. chico activo con responsable: vínculo pendiente', async () => {
  const resp = await crearUsuario(db, { email: 'f4r@test.com' });
  const u = await crearUsuario(db, { email: 'f4@test.com' });
  const chico = await nuevoChico('20000004');
  await vincular(resp, chico, 'aprobado', true);
  expect(await cargar(u, '20000004')).toEqual({ chico_id: chico, estado: 'pendiente' });
  expect(await vinculo(u, chico)).toEqual([{ estado: 'pendiente', es_responsable: false }]);
});

it('5. chico pendiente cargado por otro: vínculo pendiente', async () => {
  const resp = await crearUsuario(db, { email: 'f5r@test.com' });
  const u = await crearUsuario(db, { email: 'f5@test.com' });
  const chico = await nuevoChico('20000005', 'pendiente');
  await vincular(resp, chico, 'pendiente', true);
  expect(await cargar(u, '20000005')).toEqual({ chico_id: chico, estado: 'pendiente' });
  expect(await vinculo(u, chico)).toEqual([{ estado: 'pendiente', es_responsable: false }]);
});

it('6. chico de baja', async () => {
  const u = await crearUsuario(db, { email: 'f6@test.com' });
  await nuevoChico('20000006', 'baja');
  await expect(cargar(u, '20000006')).rejects.toThrow('Ese chico está dado de baja. Hablá con la comisión.');
});

it('7. DNI nuevo: pide los datos o crea el chico pendiente', async () => {
  const u = await crearUsuario(db, { email: 'f7@test.com' });
  await expect(cargar(u, '20000007')).rejects.toThrow(
    'Ese DNI no está en el padrón. Completá nombre, apellido y fecha de nacimiento.',
  );
  await expect(cargar(u, '20000007', ['Ana', null, '2016-05-05'])).rejects.toThrow(/no está en el padrón/);
  const r = await cargar(u, '20000007', ['Ana', 'Gómez', '2016-05-05']);
  expect(r.estado).toBe('pendiente');
  expect(await vinculo(u, r.chico_id)).toEqual([{ estado: 'pendiente', es_responsable: true }]);
  const { rows } = await db.query<{ estado: string; nombre: string }>('select estado, nombre from chicos where id = $1', [
    r.chico_id,
  ]);
  expect(rows).toEqual([{ estado: 'pendiente', nombre: 'Ana' }]);
});

it('anota la actividad sin el DNI', async () => {
  const u = await crearUsuario(db, { email: 'fact@test.com' });
  const chico = await nuevoChico('20000008');
  await cargar(u, '20000008');
  const { rows } = await db.query<{ tipo: string; detalle: unknown }>(
    'select tipo, detalle from actividad where actor_id = $1',
    [u],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].tipo).toBe('chico_cargado');
  expect(rows[0].detalle).toEqual({ chico_id: chico, resultado: 'aprobado' });
  expect(JSON.stringify(rows[0].detalle)).not.toContain('20000008');
});

it('un usuario bloqueado no puede cargar', async () => {
  const u = await crearUsuario(db, { email: 'fbloq@test.com' });
  await db.query('update perfiles set bloqueado = true where id = $1', [u]);
  await expect(cargar(u, 'xx')).rejects.toThrow('Tu cuenta está bloqueada. Hablá con la comisión.');
  await expect(como(db, u, 'select * from mis_chicos()')).rejects.toThrow(
    'Tu cuenta está bloqueada. Hablá con la comisión.',
  );
});

it('anon no puede ejecutar cargar_chico ni mis_chicos', async () => {
  await expect(como(db, null, `select cargar_chico('20000009')`)).rejects.toThrow(/permission denied/);
  await expect(como(db, null, 'select * from mis_chicos()')).rejects.toThrow(/permission denied/);
});

it('mis_chicos ordena del más grande al más chico y trae categoría, socio y cuota', async () => {
  const u = await crearUsuario(db, { email: 'fordena@test.com' });
  const chico = await nuevoChico('30000001', 'activo', '2018-01-01');
  const grande = await nuevoChico('30000002', 'activo', '2010-01-01');
  await db.query(`insert into categorias (nombre) values ('Sub-12-f') on conflict do nothing`);
  const { rows: t } = await db.query<{ id: number }>(
    `insert into tipos_cuota (nombre, monto) values ('Cuota-f', 15000) returning id`,
  );
  await db.query(
    `update chicos set tipo_cuota_id = $1, categoria_id = (select id from categorias where nombre = 'Sub-12-f') where id = $2`,
    [t[0].id, grande],
  );
  await vincular(u, chico, 'aprobado', true);
  await vincular(u, grande, 'aprobado');
  const rows = await como<{ chico_id: string; categoria: string; monto_cuota: string; numero_socio: number }>(
    db,
    u,
    'select * from mis_chicos()',
  );
  expect(rows.map((r) => r.chico_id)).toEqual([grande, chico]);
  expect(rows[0].categoria).toBe('Sub-12-f');
  expect(Number(rows[0].monto_cuota)).toBe(15000);
  expect(rows[0].numero_socio).toEqual(expect.any(Number));
  expect(rows[1].monto_cuota).toBeNull();
});

it('un segundo adulto pendiente no ve categoría ni número de socio', async () => {
  const resp = await crearUsuario(db, { email: 'fsegr@test.com' });
  const otro = await crearUsuario(db, { email: 'fsego@test.com' });
  const chico = await nuevoChico('30000003');
  await vincular(resp, chico, 'aprobado', true);
  await vincular(otro, chico, 'pendiente');
  const rows = await como(db, otro, 'select * from mis_chicos()');
  expect(rows).toEqual([
    {
      chico_id: chico,
      nombre: 'Juan',
      apellido: null,
      fecha_nacimiento: null,
      categoria: null,
      numero_socio: null,
      estado_chico: null,
      estado_vinculo: 'pendiente',
      es_responsable: false,
      monto_cuota: null,
    },
  ]);
});

it('el responsable de un chico pendiente ve sus datos; solo ve sus vínculos', async () => {
  const u = await crearUsuario(db, { email: 'fresp@test.com' });
  const otra = await crearUsuario(db, { email: 'fresp2@test.com' });
  const chico = await nuevoChico('30000004', 'pendiente');
  await vincular(u, chico, 'pendiente', true);
  const rows = await como<{ apellido: string; numero_socio: number }>(db, u, 'select * from mis_chicos()');
  expect(rows).toHaveLength(1);
  expect(rows[0].apellido).toBe('Pérez');
  expect(rows[0].numero_socio).toEqual(expect.any(Number));
  expect(await como(db, otra, 'select * from mis_chicos()')).toEqual([]);
});

it('3/4. un responsable pendiente también cuenta: el nuevo adulto queda pendiente', async () => {
  const resp = await crearUsuario(db, { email: 'fpr@test.com' });
  const u = await crearUsuario(db, { email: 'fpn@test.com' });
  const chico = await nuevoChico('40000001');
  await vincular(resp, chico, 'pendiente', true);
  expect(await cargar(u, '40000001')).toEqual({ chico_id: chico, estado: 'pendiente' });
  expect(await vinculo(u, chico)).toEqual([{ estado: 'pendiente', es_responsable: false }]);
});

it('7. valida nombre, apellido y fecha de nacimiento', async () => {
  const u = await crearUsuario(db, { email: 'fval@test.com' });
  const largo = 'a'.repeat(81);
  await expect(cargar(u, '40000002', [largo, 'Gómez', '2016-05-05'])).rejects.toThrow('Revisá el nombre y el apellido.');
  await expect(cargar(u, '40000002', ['Ana', largo, '2016-05-05'])).rejects.toThrow('Revisá el nombre y el apellido.');
  await expect(cargar(u, '40000002', ['Ana', 'Gómez', '2999-01-01'])).rejects.toThrow('Revisá la fecha de nacimiento.');
  await expect(cargar(u, '40000002', ['Ana', 'Gómez', '1990-01-01'])).rejects.toThrow('Revisá la fecha de nacimiento.');
  const r = await cargar(u, '40000002', ['  Ana ', ' Gómez  ', '2016-05-05']);
  const { rows } = await db.query<{ nombre: string; apellido: string }>('select nombre, apellido from chicos where id = $1', [
    r.chico_id,
  ]);
  expect(rows).toEqual([{ nombre: 'Ana', apellido: 'Gómez' }]);
});

it('tope de 5 vínculos nuevos por día; los ya vinculados no cuentan', async () => {
  const u = await crearUsuario(db, { email: 'flimite@test.com' });
  const primero = await nuevoChico('41000000');
  await vincular(u, primero, 'aprobado', true);
  for (let i = 1; i < 5; i++) await vincular(u, await nuevoChico(`4100000${i}`), 'aprobado', true);
  await nuevoChico('41000009');
  const msg = 'Cargaste muchos chicos hoy. Si necesitás cargar más, hablá con la comisión.';
  await expect(cargar(u, '41000009')).rejects.toThrow(msg);
  await expect(cargar(u, '41000010', ['Ana', 'Gómez', '2016-05-05'])).rejects.toThrow(msg);
  expect(await cargar(u, '41000000')).toEqual({ chico_id: primero, estado: 'aprobado' });
});

it('2 antes que 6: un vínculo pendiente de un chico dado de baja después devuelve el vínculo existente', async () => {
  const u = await crearUsuario(db, { email: 'fbaja@test.com' });
  const chico = await nuevoChico('42000001', 'baja');
  await vincular(u, chico, 'pendiente');
  expect(await cargar(u, '42000001')).toEqual({ chico_id: chico, estado: 'pendiente' });
});
