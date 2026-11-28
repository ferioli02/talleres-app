import type { PGlite } from '@electric-sql/pglite';

import { cargos, como, FUTURO, limpiar, SIN_PERMISO, socio, tipo, usuario, vincular } from './cuotas-fixtures';
import { comoServidor, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => limpiar(db));

// Un socio con cuota 1000 y extra 500 (dos cargos pendientes), su responsable y otro adulto vinculado.
async function conDeuda() {
  const com = await usuario(db, ['comision']);
  const chico = await socio(db, await tipo(db, 1000));
  await como(db, com, 'select habilitar_mes($1)', [FUTURO]);
  await como(db, com, 'select agregar_extra($1, $2, $3)', [FUTURO, 'Seguro', 500]);
  const resp = await usuario(db);
  const otro = await usuario(db);
  await vincular(db, resp, chico, 'aprobado', true);
  await vincular(db, otro, chico, 'aprobado');
  const ids = (await cargos(db, chico)).map((c) => c.id);
  return { com, chico, resp, otro, ids };
}

type Inicio = { intento: string; total: string; vence_en: Date; items: { id: number; concepto: string; monto: number }[] };
const iniciar = (u: string | null, chico: string, ids: string[]) =>
  como<Inicio>(db, u, 'select * from iniciar_pago($1, $2::bigint[])', [chico, ids], 'aal1');
const confirmar = (intento: string, pagoMp: string, monto: number | null, estado: string) =>
  comoServidor(db, 'select confirmar_pago_mp($1, $2, $3, $4)', [intento, pagoMp, monto, estado]);
const estados = async (chico: string) => (await cargos(db, chico)).map((c) => c.estado);
const pagos = async () =>
  (
    await db.query<{ medio: string; cobro: string; total: string; a_devolver: boolean; pago_mp_id: string; cargos_duplicados: string[] | null }>(
      'select medio, cobro, total, a_devolver, pago_mp_id, cargos_duplicados from pagos order by id',
    )
  ).rows;
// El registro de actividad no se vacía entre pruebas: se filtra por intento.
const anotado = async (tipoAct: string, intento: string) =>
  (
    await db.query<{ detalle: Record<string, unknown> }>(
      "select detalle from actividad where tipo = $1 and detalle ->> 'intento' = $2 order by id",
      [tipoAct, intento],
    )
  ).rows.map((r) => r.detalle);
const vencer = (intento: string) => db.query("update intentos_pago set vence_en = now() - interval '1 minute' where id = $1", [intento]);
const EN_CURSO = 'Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos.';

describe('iniciar_pago', () => {
  it('el responsable inicia: crea el intento en proceso por 30 minutos con el total y los ítems, y anota', async () => {
    const { chico, resp, ids } = await conDeuda();
    const [r] = await iniciar(resp, chico, ids);
    expect(r.total).toBe('1500.00');
    expect(r.items).toEqual([
      { id: Number(ids[0]), concepto: 'Cuota marzo 2099', monto: 1000 },
      { id: Number(ids[1]), concepto: 'Seguro', monto: 500 },
    ]);
    const { rows } = await db.query<{ estado: string; adulto_id: string; minutos: number }>(
      'select estado, adulto_id, round(extract(epoch from vence_en - creado_en) / 60)::int as minutos from intentos_pago where id = $1',
      [r.intento],
    );
    expect(rows).toEqual([{ estado: 'en_proceso', adulto_id: resp, minutos: 30 }]);
    const { rows: v } = await db.query<{ vence_en: Date }>('select vence_en from intentos_pago where id = $1', [r.intento]);
    expect(r.vence_en).toEqual(v[0].vence_en);
    expect(await anotado('pago_iniciado', r.intento)).toEqual([{ intento: r.intento, chico_id: chico, cargos: ids.map(Number), total: 1500 }]);
    expect(await estados(chico)).toEqual(['pendiente', 'pendiente']);
  });

  it('vinculado no responsable, otra familia, responsable sin aprobar, comisión y anon no pueden', async () => {
    const { com, chico, otro, ids } = await conDeuda();
    const ajeno = await usuario(db);
    const pendiente = await usuario(db);
    const otroChico = await socio(db, await tipo(db, 1000));
    await vincular(db, ajeno, otroChico, 'aprobado', true);
    for (const u of [otro, ajeno, com]) await expect(iniciar(u, chico, ids)).rejects.toThrow(SIN_PERMISO);
    // el responsable con el vínculo todavía pendiente tampoco
    await db.query('update vinculos set adulto_id = $1, estado = $2 where chico_id = $3 and es_responsable', [pendiente, 'pendiente', chico]);
    await expect(iniciar(pendiente, chico, ids)).rejects.toThrow(SIN_PERMISO);
    await expect(iniciar(null, chico, ids)).rejects.toThrow(/permission denied/);
    expect((await db.query('select 1 from intentos_pago')).rows).toHaveLength(0);
  });

  it('lista vacía, cargo ajeno, pagado o inexistente: no inicia nada', async () => {
    const { com, chico, resp, ids } = await conDeuda();
    const otro = await socio(db, await tipo(db, 1000));
    await db.query('select generar_cargos_pendientes($1)', [otro]);
    const ajeno = (await cargos(db, otro))[0].id;
    await como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, [ids[0]]]);
    await expect(iniciar(resp, chico, [])).rejects.toThrow('Elegí qué cargos pagar.');
    const msg = 'Alguno de esos cargos no se puede pagar. Actualizá la pantalla y probá de nuevo.';
    for (const lista of [[ids[1], ajeno], [ids[0], ids[1]], [ids[1], '999999']]) await expect(iniciar(resp, chico, lista)).rejects.toThrow(msg);
    expect((await db.query('select 1 from intentos_pago')).rows).toHaveLength(0);
  });

  it('un cargo en proceso no se puede volver a pagar ni cobrar en efectivo', async () => {
    const { com, chico, resp, ids } = await conDeuda();
    await iniciar(resp, chico, [ids[0]]);
    await expect(iniciar(resp, chico, ids)).rejects.toThrow(EN_CURSO);
    await expect(como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, [ids[0]]])).rejects.toThrow(EN_CURSO);
    await iniciar(resp, chico, [ids[1]]);
    expect(await estados(chico)).toEqual(['pendiente', 'pendiente']);
  });

  it('vencido el intento, se puede iniciar otro y cobrar en efectivo', async () => {
    const { com, chico, resp, ids } = await conDeuda();
    const [r] = await iniciar(resp, chico, ids);
    await vencer(r.intento);
    await iniciar(resp, chico, [ids[0]]).then(([n]) => vencer(n.intento));
    await como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, ids]);
    expect(await estados(chico)).toEqual(['pagado', 'pagado']);
  });
});

describe('confirmar_pago_mp', () => {
  async function iniciado() {
    const d = await conDeuda();
    const [r] = await iniciar(d.resp, d.chico, d.ids);
    return { ...d, intento: r.intento };
  }

  it('aprobado con el monto justo: pago de Mercado Pago de la familia, cargos pagados, intento aprobado', async () => {
    const { chico, ids, intento } = await iniciado();
    await confirmar(intento, '123', 1500, 'approved');
    expect(await pagos()).toEqual([{ medio: 'mercadopago', cobro: 'familia', total: '1500.00', a_devolver: false, pago_mp_id: '123', cargos_duplicados: null }]);
    expect(await estados(chico)).toEqual(['pagado', 'pagado']);
    expect((await db.query('select cargo_id from pago_cargos order by cargo_id')).rows).toEqual(ids.map((id) => ({ cargo_id: id })));
    expect((await db.query('select estado, pago_mp_id from intentos_pago')).rows).toEqual([{ estado: 'aprobado', pago_mp_id: '123' }]);
    expect(await anotado('pago_mp_acreditado', intento)).toHaveLength(1);
  });

  it('el mismo aviso dos veces no duplica nada', async () => {
    const { intento } = await iniciado();
    await confirmar(intento, '123', 1500, 'approved');
    await confirmar(intento, '123', 1500, 'approved');
    expect(await pagos()).toHaveLength(1);
    expect(await anotado('pago_mp_acreditado', intento)).toHaveLength(1);
    expect(await anotado('pago_para_devolver', intento)).toHaveLength(0);
  });

  const estadoIntento = async () => (await db.query<{ estado: string }>('select estado from intentos_pago')).rows[0].estado;

  it('monto distinto no acredita: queda un pago para devolver (la comisión lo ve) y el aviso repetido no lo anota de nuevo', async () => {
    const { chico, resp, ids, intento } = await iniciado();
    await confirmar(intento, '123', 1000, 'approved');
    await confirmar(intento, '123', 1000, 'approved');
    expect(await pagos()).toEqual([
      { medio: 'mercadopago', cobro: 'familia', total: '1000.00', a_devolver: true, pago_mp_id: '123', cargos_duplicados: ids },
    ]);
    expect(await estados(chico)).toEqual(['pendiente', 'pendiente']);
    expect(await estadoIntento()).toBe('devolver');
    expect(await anotado('pago_monto_distinto', intento)).toEqual([{ intento, pago_mp_id: '123', monto: 1000, total: 1500 }]);
    // los cargos quedan libres para pagar de nuevo
    await iniciar(resp, chico, ids);
  });

  it('en otra moneda (monto vacío) queda para devolver por el total del intento', async () => {
    const { intento } = await iniciado();
    await confirmar(intento, '124', null, 'approved');
    expect((await pagos()).map((p) => [p.total, p.a_devolver])).toEqual([['1500.00', true]]);
    expect(await anotado('pago_monto_distinto', intento)).toEqual([{ intento, pago_mp_id: '124', monto: null, total: 1500 }]);
  });

  it('rechazado libera el cargo: se puede volver a pagar', async () => {
    const { chico, resp, ids, intento } = await iniciado();
    await confirmar(intento, '123', 1500, 'rejected');
    expect((await db.query('select estado from intentos_pago')).rows).toEqual([{ estado: 'rechazado' }]);
    expect(await pagos()).toEqual([]);
    await iniciar(resp, chico, ids);
  });

  it('pendiente (por ejemplo, pago en efectivo en un local) no cambia nada: sigue en proceso', async () => {
    const { intento } = await iniciado();
    await confirmar(intento, '123', 1500, 'in_process');
    expect((await db.query('select estado from intentos_pago')).rows).toEqual([{ estado: 'en_proceso' }]);
  });

  it('si el cargo ya se cobró en efectivo, el pago queda para devolver y los cargos no se tocan', async () => {
    const { com, chico, ids, intento } = await iniciado();
    await vencer(intento);
    await como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, [ids[0]]]);
    await confirmar(intento, '123', 1500, 'approved');
    const [, mp] = await pagos();
    expect(mp).toEqual({ medio: 'mercadopago', cobro: 'familia', total: '1500.00', a_devolver: true, pago_mp_id: '123', cargos_duplicados: ids });
    expect(await estados(chico)).toEqual(['pagado', 'pendiente']);
    expect((await db.query('select count(*)::int as n from pago_cargos')).rows).toEqual([{ n: 1 }]);
    expect(await anotado('pago_para_devolver', intento)).toEqual([{ intento, pago_mp_id: '123', chico_id: chico, total: 1500 }]);
    expect(await estadoIntento()).toBe('devolver');
  });

  it('si la comisión perdonó un cargo mientras se pagaba, el pago queda para devolver', async () => {
    const { com, chico, ids, intento } = await iniciado();
    await como(db, com, 'select perdonar_deuda($1::bigint[], $2)', [[ids[0]], 'Beca']);
    await confirmar(intento, '123', 1500, 'approved');
    expect((await pagos()).map((p) => p.a_devolver)).toEqual([true]);
    expect(await estados(chico)).toEqual(['perdonado', 'pendiente']);
    expect(await estadoIntento()).toBe('devolver');
  });

  it('aprobado sobre un intento vencido, con los cargos todavía pendientes: se acredita', async () => {
    const { chico, intento } = await iniciado();
    await vencer(intento);
    await confirmar(intento, '123', 1500, 'approved');
    expect((await pagos()).map((p) => p.a_devolver)).toEqual([false]);
    expect(await estados(chico)).toEqual(['pagado', 'pagado']);
    expect(await estadoIntento()).toBe('aprobado');
  });

  it('aprobado después de un rechazo del mismo intento (otro intento de pago): se acredita', async () => {
    const { chico, intento } = await iniciado();
    await confirmar(intento, '122', 1500, 'rejected');
    await confirmar(intento, '123', 1500, 'approved');
    expect(await estados(chico)).toEqual(['pagado', 'pagado']);
    expect(await estadoIntento()).toBe('aprobado');
  });

  it('una devolución o contracargo de un pago acreditado se anota una vez por estado, sin tocar los cargos', async () => {
    const { chico, intento } = await iniciado();
    await confirmar(intento, '123', 1500, 'approved');
    await confirmar(intento, '123', 1500, 'refunded');
    await confirmar(intento, '123', 1500, 'refunded');
    await confirmar(intento, '123', 1500, 'charged_back');
    expect(await anotado('pago_mp_devuelto', intento)).toEqual([
      { intento, pago_mp_id: '123', estado: 'refunded', chico_id: chico, total: 1500 },
      { intento, pago_mp_id: '123', estado: 'charged_back', chico_id: chico, total: 1500 },
    ]);
    expect(await estados(chico)).toEqual(['pagado', 'pagado']);
    expect(await pagos()).toHaveLength(1);
  });

  it('un segundo pago aprobado del mismo intento queda para devolver', async () => {
    const { intento } = await iniciado();
    await confirmar(intento, '123', 1500, 'approved');
    await confirmar(intento, '124', 1500, 'approved');
    expect((await pagos()).map((p) => p.a_devolver)).toEqual([false, true]);
    expect(await estadoIntento()).toBe('devolver');
  });

  it('un intento que no existe no hace nada', async () => {
    await confirmar('00000000-0000-0000-0000-000000000000', '123', 1500, 'approved');
    expect(await pagos()).toEqual([]);
  });

  it('una familia (ni nadie con sesión) puede confirmar ni guardar la preferencia', async () => {
    const { resp, com, intento } = await iniciado();
    for (const u of [resp, com]) {
      await expect(como(db, u, 'select confirmar_pago_mp($1, $2, $3, $4)', [intento, '1', 1500, 'approved'])).rejects.toThrow(/permission denied/);
      await expect(como(db, u, 'select guardar_preferencia($1, $2)', [intento, 'pref'])).rejects.toThrow(/permission denied/);
    }
    await expect(como(db, null, 'select confirmar_pago_mp($1, $2, $3, $4)', [intento, '1', 1500, 'approved'])).rejects.toThrow(/permission denied/);
    expect(await pagos()).toEqual([]);
  });

  it('el servidor guarda la preferencia', async () => {
    const { intento } = await iniciado();
    await comoServidor(db, 'select guardar_preferencia($1, $2)', [intento, 'pref-1']);
    expect((await db.query('select preferencia_id from intentos_pago')).rows).toEqual([{ preferencia_id: 'pref-1' }]);
  });

  it('si Mercado Pago no creó la preferencia (vacía), el intento se libera', async () => {
    const { chico, resp, ids, intento } = await iniciado();
    await comoServidor(db, 'select guardar_preferencia($1, null)', [intento]);
    expect((await db.query('select estado from intentos_pago')).rows).toEqual([{ estado: 'rechazado' }]);
    await iniciar(resp, chico, ids);
  });
});

describe('lo que ven la familia y la comisión', () => {
  it('estado_cuenta dice qué cargos están en proceso', async () => {
    const { chico, resp, ids } = await conDeuda();
    await iniciar(resp, chico, [ids[1]]);
    const filas = await como<{ en_proceso: boolean }>(db, resp, 'select * from estado_cuenta($1)', [chico], 'aal1');
    expect(filas.map((f) => f.en_proceso)).toEqual([false, true]);
  });

  it('estado_intento: el adulto que lo inició ve si se acreditó; otro no', async () => {
    const { chico, resp, otro, ids } = await conDeuda();
    const [r] = await iniciar(resp, chico, ids);
    const estado = (u: string) => como<{ e: string }>(db, u, 'select estado_intento($1) as e', [r.intento], 'aal1');
    expect(await estado(resp)).toEqual([{ e: 'en_proceso' }]);
    await confirmar(r.intento, '9', 1500, 'approved');
    expect(await estado(resp)).toEqual([{ e: 'aprobado' }]);
    await confirmar(r.intento, '10', 1500, 'approved');
    expect(await estado(resp)).toEqual([{ e: 'devolver' }]);
    await expect(estado(otro)).rejects.toThrow(SIN_PERMISO);
  });

  it('historial_pagos marca y filtra los pagos para devolver, con sus conceptos', async () => {
    const { com, chico, resp, ids } = await conDeuda();
    const [r] = await iniciar(resp, chico, ids);
    await vencer(r.intento);
    await como(db, com, 'select cobrar_efectivo($1, $2::bigint[])', [chico, ids]);
    await confirmar(r.intento, '123', 1500, 'approved');
    type Fila = { a_devolver: boolean; conceptos: string[]; medio: string };
    const todos = await como<Fila>(db, com, 'select * from historial_pagos()');
    expect(todos.map((f) => [f.medio, f.a_devolver, f.conceptos])).toEqual([
      ['mercadopago', true, ['Cuota marzo 2099', 'Seguro']],
      ['efectivo', false, ['Cuota marzo 2099', 'Seguro']],
    ]);
    const devolver = await como<Fila>(db, com, 'select * from historial_pagos(p_a_devolver => true)');
    expect(devolver.map((f) => f.medio)).toEqual(['mercadopago']);
  });
});
