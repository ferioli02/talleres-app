import type { PGlite } from '@electric-sql/pglite';

import { actividad, cargos, como, FUTURO, limpiar, SIN_PERMISO, socio, tipo, usuario } from './cuotas-fixtures';
import { nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => limpiar(db));

// Un socio con la cuota de 1000 y un extra de 500 en el mes de FUTURO: dos cargos pendientes.
async function conDeuda() {
  const com = await usuario(db, ['comision']);
  const chico = await socio(db, await tipo(db, 1000));
  await como(db, com, 'select habilitar_mes($1)', [FUTURO]);
  await como(db, com, 'select agregar_extra($1, $2, $3)', [FUTURO, 'Seguro', 500]);
  const ids = (await cargos(db, chico)).map((c) => c.id);
  return { com, chico, ids };
}

const cobrar = (u: string, chico: string, ids: string[], aal = 'aal2') =>
  como<{ id: string }>(db, u, 'select cobrar_efectivo($1, $2::bigint[]) as id', [chico, ids], aal);

const estados = async (chico: string) => (await cargos(db, chico)).map((c) => c.estado);
const cantidad = async (tabla: string) => (await db.query<{ n: number }>(`select count(*)::int as n from ${tabla}`)).rows[0].n;

describe('cobrar_efectivo', () => {
  it('cobra dos cargos en un pago con la suma, los marca pagados y anota', async () => {
    const { com, chico, ids } = await conDeuda();
    const [{ id }] = await cobrar(com, chico, ids);
    const { rows } = await db.query<{ total: string; medio: string; cobro: string; cobrado_por: string }>(
      'select total, medio, cobro, cobrado_por from pagos where id = $1',
      [id],
    );
    expect(rows).toEqual([{ total: '1500.00', medio: 'efectivo', cobro: 'comision', cobrado_por: com }]);
    expect(await cantidad('pago_cargos')).toBe(2);
    expect(await estados(chico)).toEqual(['pagado', 'pagado']);
    const anotado = (await actividad(db, com)).filter((a) => a.tipo === 'cobro_efectivo');
    expect(anotado).toEqual([
      {
        tipo: 'cobro_efectivo',
        detalle: { pago_id: Number(id), chico_id: chico, conceptos: ['Cuota marzo 2099', 'Seguro'], total: 1500 },
      },
    ]);
  });

  it('puede cobrar solo una parte y el resto sigue pendiente', async () => {
    const { com, chico, ids } = await conDeuda();
    await cobrar(com, chico, [ids[1]]);
    expect(await estados(chico)).toEqual(['pendiente', 'pagado']);
  });

  it('si algo no sirve, no cobra nada: cargo ajeno, ya pagado, perdonado, inexistente o lista vacía', async () => {
    const { com, chico, ids } = await conDeuda();
    const otro = await socio(db, await tipo(db, 1000));
    await como(db, com, 'select habilitar_mes($1)', ['2099-04-01']);
    const ajeno = (await cargos(db, otro))[0].id;
    const propios = (await cargos(db, chico)).map((c) => c.id);
    await cobrar(com, chico, [ids[0]]);
    await como(db, com, 'select perdonar_deuda($1::bigint[], $2)', [[propios[2]], 'Beca']);
    const msg = 'Alguno de esos cargos no se puede cobrar. Actualizá la pantalla y probá de nuevo.';
    for (const lista of [[ids[1], ajeno], [ids[0], ids[1]], [ids[1], propios[2]], [ids[1], '999999']]) {
      await expect(cobrar(com, chico, lista)).rejects.toThrow(msg);
    }
    await expect(cobrar(com, chico, [])).rejects.toThrow('Elegí qué cargos cobrar.');
    expect(await estados(chico)).toEqual(['pagado', 'pendiente', 'perdonado']);
    expect(await estados(otro)).toEqual(['pendiente']);
    expect(await cantidad('pagos')).toBe(1);
  });

  it('un cargo repetido en la lista se cobra una vez', async () => {
    const { com, chico, ids } = await conDeuda();
    const [{ id }] = await cobrar(com, chico, [ids[0], ids[0]]);
    const { rows } = await db.query<{ total: string }>('select total from pagos where id = $1', [id]);
    expect(rows[0].total).toBe('1000.00');
  });

  it('dos cobros del mismo cargo juntos: gana uno solo', async () => {
    const { com, chico, ids } = await conDeuda();
    const otraComision = await usuario(db, ['comision']);
    const r = await Promise.allSettled([cobrar(com, chico, [ids[0]]), cobrar(otraComision, chico, [ids[0]])]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await cantidad('pagos')).toBe(1);
    expect(await cantidad('pago_cargos')).toBe(1);
  });

  it('la base no deja anotar el mismo cargo en dos pagos (regla B)', async () => {
    const { com, chico, ids } = await conDeuda();
    await cobrar(com, chico, [ids[0]]);
    const { rows } = await db.query<{ id: string }>(
      `insert into pagos (chico_id, medio, cobro, total) values ($1, 'mercadopago', 'familia', 1000) returning id`,
      [chico],
    );
    await expect(
      db.query('insert into pago_cargos (pago_id, cargo_id, monto) values ($1, $2, 1000)', [rows[0].id, ids[0]]),
    ).rejects.toThrow(/duplicate key|unique/);
  });

  it('un admin con aal2 cobra como comisión; familia, anon y comisión con aal1 no', async () => {
    const { chico, ids } = await conDeuda();
    const admin = await usuario(db, ['admin']);
    await cobrar(admin, chico, [ids[0]]);
    expect((await db.query<{ cobro: string }>('select cobro from pagos')).rows).toEqual([{ cobro: 'comision' }]);
    const com = await usuario(db, ['comision']);
    await expect(cobrar(com, chico, [ids[1]], 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(cobrar(await usuario(db), chico, [ids[1]])).rejects.toThrow(SIN_PERMISO);
    await expect(cobrar(null as unknown as string, chico, [ids[1]])).rejects.toThrow(/permission denied/);
    expect(await estados(chico)).toEqual(['pagado', 'pendiente']);
  });

  it('el store cobra y queda cobro = store', async () => {
    const { chico, ids } = await conDeuda();
    await cobrar(await usuario(db, ['store']), chico, ids, 'aal1');
    expect((await db.query<{ cobro: string }>('select cobro from pagos')).rows).toEqual([{ cobro: 'store' }]);
  });
});

describe('perdonar_deuda', () => {
  const perdonar = (u: string, ids: string[], motivo: string, aal = 'aal2') =>
    como<{ n: number }>(db, u, 'select perdonar_deuda($1::bigint[], $2) as n', [ids, motivo], aal);

  it('sin motivo da error y no perdona; con motivo perdona y anota', async () => {
    const { com, chico, ids } = await conDeuda();
    for (const motivo of ['', '   ', 'x'.repeat(201)]) {
      await expect(perdonar(com, ids, motivo)).rejects.toThrow('Escribí el motivo (hasta 200 letras).');
    }
    expect(await estados(chico)).toEqual(['pendiente', 'pendiente']);
    expect((await perdonar(com, ids, ' Familia sin trabajo '))[0].n).toBe(2);
    expect(await estados(chico)).toEqual(['perdonado', 'perdonado']);
    expect((await actividad(db, com)).filter((a) => a.tipo === 'deuda_perdonada')).toEqual([
      { tipo: 'deuda_perdonada', detalle: { cargos: ids.map(Number), chicos: [chico], total: 1500, motivo: 'Familia sin trabajo' } },
    ]);
  });

  it('solo perdona pendientes y todo o nada; lista vacía da error', async () => {
    const { com, chico, ids } = await conDeuda();
    await cobrar(com, chico, [ids[0]]);
    await expect(perdonar(com, ids, 'Beca')).rejects.toThrow(
      'Alguno de esos cargos no se puede perdonar. Actualizá la pantalla y probá de nuevo.',
    );
    await expect(perdonar(com, [], 'Beca')).rejects.toThrow('Elegí qué deuda perdonar.');
    expect(await estados(chico)).toEqual(['pagado', 'pendiente']);
  });

  it('familia, store y comisión con aal1 no pueden', async () => {
    const { com, chico, ids } = await conDeuda();
    for (const u of [await usuario(db), await usuario(db, ['store'])]) {
      await expect(perdonar(u, ids, 'Beca')).rejects.toThrow(SIN_PERMISO);
    }
    await expect(perdonar(com, ids, 'Beca', 'aal1')).rejects.toThrow(SIN_PERMISO);
    expect(await estados(chico)).toEqual(['pendiente', 'pendiente']);
  });
});

describe('historial_pagos', () => {
  type Fila = { pago_id: string; chico: string; medio: string; cobro: string; conceptos: string[]; total: string };
  const historial = (u: string, ...args: unknown[]) =>
    como<Fila>(db, u, 'select * from historial_pagos($1, $2, $3, $4)', [args[0] ?? null, args[1] ?? null, args[2] ?? null, args[3] ?? null]);

  it('trae los conceptos por separado, filtra por medio, quién cobró y fechas, y ordena del más nuevo', async () => {
    const { com, chico, ids } = await conDeuda();
    const otro = await socio(db, await tipo(db, 1000));
    await como(db, com, 'select habilitar_mes($1)', ['2099-04-01']);
    const [{ id: p1 }] = await cobrar(com, chico, ids);
    const [{ id: p2 }] = await cobrar(await usuario(db, ['store']), otro, [(await cargos(db, otro))[0].id], 'aal1');
    await db.query(`update pagos set creado_en = now() - interval '10 days' where id = $1`, [p1]);
    await db.query(
      `insert into pagos (chico_id, medio, cobro, total) values ($1, 'mercadopago', 'familia', 100)`,
      [chico],
    );

    const todos = await historial(com);
    expect(todos.map((f) => f.medio)).toEqual(['mercadopago', 'efectivo', 'efectivo']);
    expect(todos[2]).toMatchObject({ pago_id: p1, cobro: 'comision', conceptos: ['Cuota marzo 2099', 'Seguro'], total: '1500.00' });
    expect((await historial(com, null, null, 'mercadopago')).map((f) => f.cobro)).toEqual(['familia']);
    expect((await historial(com, null, null, 'efectivo', 'store')).map((f) => f.pago_id)).toEqual([p2]);
    expect((await historial(com, null, null, null, 'comision')).map((f) => f.pago_id)).toEqual([p1]);
    const hace5 = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
    expect((await historial(com, hace5, null)).map((f) => f.pago_id)).not.toContain(p1);
    expect((await historial(com, null, hace5)).map((f) => f.pago_id)).toEqual([p1]);
  });

  it('familia, anon y comisión con aal1 no la ven; la tabla no se lee directo con aal1', async () => {
    const { com } = await conDeuda();
    await expect(historial(await usuario(db))).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, com, 'select * from historial_pagos()', [], 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, null, 'select * from historial_pagos()')).rejects.toThrow(/permission denied/);
    for (const tabla of ['pagos', 'pago_cargos']) {
      expect(await como(db, com, `select * from ${tabla}`, [], 'aal1')).toEqual([]);
      await expect(como(db, null, `select * from ${tabla}`)).rejects.toThrow(/permission denied/);
    }
  });
});
