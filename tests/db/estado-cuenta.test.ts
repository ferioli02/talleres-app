import type { PGlite } from '@electric-sql/pglite';

import { cargos, como, FUTURO, limpiar, SIN_PERMISO, socio, tipo, usuario, VENCIDO, vincular } from './cuotas-fixtures';
import { insertarChico, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => limpiar(db));

type Cuenta = { cargo_id: string; concepto: string; monto: string; estado: string; es_extra: boolean };
const cuenta = (u: string, chico: string, aal = 'aal2') => como<Cuenta>(db, u, 'select * from estado_cuenta($1)', [chico], aal);
const socios = (u: string, texto: string | null = null, aal = 'aal1') =>
  como<{ numero_socio: number; apellido: string; nombre: string; dni: string; debe: boolean; deuda: string }>(
    db,
    u,
    'select * from estado_socios($1)',
    [texto],
    aal,
  );

// Mes vencido (cuota 1000) y mes futuro (cuota 1000 + extra 500).
async function conDeuda() {
  const com = await usuario(db, ['comision']);
  const chico = await socio(db, await tipo(db, 1000));
  await como(db, com, 'select habilitar_mes($1)', [FUTURO]);
  await como(db, com, 'select agregar_extra($1, $2, $3)', [FUTURO, 'Seguro', 500]);
  return { com, chico };
}

describe('estado_cuenta', () => {
  it('lista solo lo pendiente, ordenado por vencimiento y con la cuota antes que los extras', async () => {
    const { com, chico } = await conDeuda();
    await como(db, com, 'select habilitar_mes($1)', [VENCIDO]);
    const filas = await cuenta(com, chico);
    expect(filas.map((f) => [f.concepto, f.monto, f.es_extra, f.estado])).toEqual([
      ['Cuota marzo 2000', '1000.00', false, 'pendiente'],
      ['Cuota marzo 2099', '1000.00', false, 'pendiente'],
      ['Seguro', '500.00', true, 'pendiente'],
    ]);
    await como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, [filas[0].cargo_id]]);
    expect((await cuenta(com, chico)).map((f) => f.concepto)).toEqual(['Cuota marzo 2099', 'Seguro']);
  });

  it('la familia con vínculo aprobado la ve, aunque no sea responsable', async () => {
    const { chico } = await conDeuda();
    const resp = await usuario(db);
    const otro = await usuario(db);
    await vincular(db, resp, chico, 'aprobado', true);
    await vincular(db, otro, chico, 'aprobado');
    expect(await cuenta(resp, chico, 'aal1')).toHaveLength(2);
    expect(await cuenta(otro, chico, 'aal1')).toHaveLength(2);
  });

  it('adulto pendiente, de otra familia, sin rol o anon: error', async () => {
    const { chico } = await conDeuda();
    const pendiente = await usuario(db);
    await vincular(db, pendiente, chico, 'pendiente');
    const ajeno = await usuario(db);
    await vincular(db, ajeno, await socio(db), 'aprobado', true);
    for (const u of [pendiente, ajeno, await usuario(db)]) {
      await expect(cuenta(u, chico, 'aal1')).rejects.toThrow(SIN_PERMISO);
    }
    await expect(como(db, null, 'select * from estado_cuenta($1)', [chico])).rejects.toThrow(/permission denied/);
  });

  it('un adulto bloqueado no la ve y la comisión con aal1 tampoco', async () => {
    const { com, chico } = await conDeuda();
    const u = await usuario(db);
    await vincular(db, u, chico, 'aprobado', true);
    await db.query('update perfiles set bloqueado = true where id = $1', [u]);
    await expect(cuenta(u, chico, 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(cuenta(com, chico, 'aal1')).rejects.toThrow(SIN_PERMISO);
  });
});

describe('el borde del vencimiento', () => {
  // Un cargo que vence hoy todavía está al día; el que venció ayer, debe.
  async function conCargoQueVence(dias: number) {
    const chico = await socio(db, await tipo(db, 1000));
    await db.query(`insert into meses (periodo, vence) values ('2098-01-01', current_date + $1::int)`, [dias]);
    await db.query(`insert into cargos (chico_id, periodo, concepto, monto, vence) values ($1, '2098-01-01', 'Cuota', 1000, current_date + $2::int)`, [chico, dias]);
    const u = await usuario(db);
    await vincular(db, u, chico, 'aprobado', true);
    const com = await usuario(db, ['comision']);
    return { u, com };
  }

  it('vence hoy: al día', async () => {
    const { u, com } = await conCargoQueVence(0);
    expect((await socios(com, null, 'aal2'))[0]).toMatchObject({ debe: false, deuda: '1000.00' });
    expect(await como(db, u, 'select debe from mis_chicos()', [], 'aal1')).toEqual([{ debe: false }]);
  });

  it('venció ayer: debe', async () => {
    const { u, com } = await conCargoQueVence(-1);
    expect((await socios(com, null, 'aal2'))[0]).toMatchObject({ debe: true, deuda: '1000.00' });
    expect(await como(db, u, 'select debe from mis_chicos()', [], 'aal1')).toEqual([{ debe: true }]);
  });
});

describe('estado_socios', () => {
  it('lista los activos por apellido, con el DNI tapado y debe/deuda', async () => {
    const { com } = await conDeuda();
    await como(db, com, 'select habilitar_mes($1)', [VENCIDO]);
    const alDia = await socio(db);
    await socio(db, null, 'baja');
    await db.query(`update chicos set apellido = 'Zapata' where id = $1`, [alDia]);
    const filas = await socios(com, null, 'aal2');
    expect(filas.map((f) => [f.apellido, f.debe, f.deuda])).toEqual([
      ['Pérez', true, '2500.00'],
      ['Zapata', false, '0'],
    ]);
    expect(filas[0].dni).toMatch(/^\*\*\.\*\*\*\.[0-9]{3}$/);
  });

  it('un mes lejano no hace que deba y uno ya vencido sí', async () => {
    const { com } = await conDeuda();
    expect((await socios(com, null, 'aal2'))[0].debe).toBe(false);
    await como(db, com, 'select habilitar_mes($1)', [VENCIDO]);
    expect((await socios(com, null, 'aal2'))[0].debe).toBe(true);
  });

  it('busca por DNI completo, por número de socio y por nombre o apellido', async () => {
    const { com } = await conDeuda();
    const buscado = await insertarChico(db, '71234567', { nombre: 'María José', apellido: 'Gómez', socio: 4321 });
    const ids = async (texto: string) => (await socios(com, texto, 'aal2')).map((f) => f.numero_socio);
    expect(await socios(com, null, 'aal2')).toHaveLength(2);
    expect(await ids('71234567')).toEqual([buscado.numero_socio]);
    expect(await ids('71234568')).toEqual([]);
    expect(await ids('4321')).toEqual([4321]);
    expect(await ids('ómez')).toEqual([4321]);
    expect(await ids('maría josé')).toEqual([4321]);
    expect(await ids('gómez maría')).toEqual([4321]);
    expect(await ids('%')).toEqual([]);
    expect(await ids('x_y')).toEqual([]);
  });
});

describe('store', () => {
  it('sin verificación en dos pasos usa las cuatro funciones y cobra con cobro = store', async () => {
    const { chico } = await conDeuda();
    const store = await usuario(db, ['store']);
    const fila = (await socios(store))[0];
    expect(fila.dni).toMatch(/^\*\*\.\*\*\*\.[0-9]{3}$/);
    const ids = (await cuenta(store, chico, 'aal1')).map((f) => f.cargo_id);
    expect(ids).toHaveLength(2);
    await como(db, store, 'select cobrar_efectivo($1, $2::bigint[])', [chico, ids]);
    const h = await como<{ cobro: string; conceptos: string[] }>(db, store, 'select * from historial_pagos(null, null, null, null)');
    expect(h).toMatchObject([{ cobro: 'store', conceptos: ['Cuota marzo 2099', 'Seguro'] }]);
  });

  it('sin rol de store no usa nada de esto', async () => {
    const { chico } = await conDeuda();
    const u = await usuario(db);
    await expect(socios(u)).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, u, 'select * from historial_pagos()')).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, u, 'select cobrar_efectivo($1, $2::bigint[])', [chico, [1]])).rejects.toThrow(SIN_PERMISO);
  });

  it('no perdona, no habilita meses, no agrega extras y no lee las tablas directo', async () => {
    const { chico } = await conDeuda();
    const store = await usuario(db, ['store']);
    const [{ id }] = await cargos(db, chico);
    for (const [sql, p] of [
      ['select perdonar_deuda($1::bigint[], $2)', [[id], 'Beca']],
      ['select habilitar_mes($1)', ['2099-05-01']],
      ['select agregar_extra($1, $2, $3)', [FUTURO, 'Otro', 100]],
    ] as [string, unknown[]][]) {
      await expect(como(db, store, sql, p, 'aal1')).rejects.toThrow(SIN_PERMISO);
      await expect(como(db, store, sql, p)).rejects.toThrow(SIN_PERMISO);
    }
    for (const tabla of ['chicos', 'cargos', 'pagos', 'pago_cargos', 'meses', 'extras']) {
      expect(await como(db, store, `select ${tabla === 'pago_cargos' ? 'cargo_id' : tabla === 'meses' ? 'periodo' : 'id'} from ${tabla}`, [], 'aal1')).toEqual([]);
    }
    await expect(como(db, store, 'select fecha_cifrada from chicos', [], 'aal1')).rejects.toThrow(/permission denied/);
  });
});

describe('mis_chicos: debe y deuda', () => {
  type Fila = { chico_id: string; debe: boolean | null; deuda: string | null };
  const mis = (u: string) => como<Fila>(db, u, 'select chico_id, debe, deuda from mis_chicos()', [], 'aal1');

  it('debe es falso antes del vencimiento y verdadero después; deuda suma todo lo pendiente', async () => {
    const { com, chico } = await conDeuda();
    const u = await usuario(db);
    await vincular(db, u, chico, 'aprobado', true);
    expect(await mis(u)).toEqual([{ chico_id: chico, debe: false, deuda: '1500.00' }]);
    await como(db, com, 'select habilitar_mes($1)', [VENCIDO]);
    expect(await mis(u)).toEqual([{ chico_id: chico, debe: true, deuda: '2500.00' }]);
  });

  it('al día: debe falso y deuda 0; el vínculo pendiente no ve nada', async () => {
    const { com, chico } = await conDeuda();
    const u = await usuario(db);
    const pendiente = await usuario(db);
    await vincular(db, u, chico, 'aprobado', true);
    await vincular(db, pendiente, chico, 'pendiente');
    const ids = (await cuenta(com, chico)).map((f) => f.cargo_id);
    await como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, ids]);
    expect(await mis(u)).toEqual([{ chico_id: chico, debe: false, deuda: '0' }]);
    expect(await mis(pendiente)).toEqual([{ chico_id: chico, debe: null, deuda: null }]);
  });
});
