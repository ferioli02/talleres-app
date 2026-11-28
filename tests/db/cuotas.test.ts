import type { PGlite } from '@electric-sql/pglite';

import { actividad, cargos, categoria, como, FUTURO, limpiar, SIN_PERMISO, socio, tipo, usuario, VENCIDO } from './cuotas-fixtures';
import { insertarChico, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => limpiar(db));

const habilitar = (u: string, periodo: string) => como<{ n: number }>(db, u, 'select habilitar_mes($1) as n', [periodo]).then((r) => r[0].n);
const extra = (u: string, periodo: string, concepto: string, monto: number) =>
  como<{ n: number }>(db, u, 'select agregar_extra($1, $2, $3) as n', [periodo, concepto, monto]).then((r) => r[0].n);

describe('habilitar_mes', () => {
  it('crea un cargo por socio activo con cuota mayor a 0; becado, sin tipo, baja y pendiente no', async () => {
    const com = await usuario(db, ['comision']);
    const t = await tipo(db, 1000);
    const activo = await socio(db, t);
    const becado = await socio(db, await tipo(db, 0));
    const sinTipo = await socio(db);
    const baja = await socio(db, t, 'baja');
    const pendiente = await socio(db, t, 'pendiente');
    expect(await habilitar(com, FUTURO)).toBe(1);
    const c = await cargos(db, activo);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ concepto: 'Cuota marzo 2099', monto: '1000.00', estado: 'pendiente' });
    expect(c[0].vence.toISOString().slice(0, 10)).toBe('2099-03-10');
    for (const id of [becado, sinTipo, baja, pendiente]) expect(await cargos(db, id)).toEqual([]);
    expect(await actividad(db, com)).toEqual([{ tipo: 'mes_habilitado', detalle: { periodo: FUTURO, cargos_creados: 1 } }]);
  });

  it('repetir el mes no duplica cargos ni meses', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db, await tipo(db, 1000));
    expect(await habilitar(com, FUTURO)).toBe(1);
    expect(await habilitar(com, FUTURO)).toBe(0);
    expect(await cargos(db, a)).toHaveLength(1);
    const { rows } = await db.query('select * from meses');
    expect(rows).toHaveLength(1);
  });

  it('el monto del cargo queda congelado aunque cambie el tipo de cuota', async () => {
    const com = await usuario(db, ['comision']);
    const t = await tipo(db, 1000);
    const a = await socio(db, t);
    await habilitar(com, FUTURO);
    await db.query('update tipos_cuota set monto = 2500 where id = $1', [t]);
    expect((await cargos(db, a))[0].monto).toBe('1000.00');
    await habilitar(com, '2099-04-01');
    expect((await cargos(db, a)).map((c) => c.monto)).toEqual(['1000.00', '2500.00']);
  });

  it('rechaza una fecha que no es el primer día del mes', async () => {
    const com = await usuario(db, ['comision']);
    await expect(habilitar(com, '2099-03-15')).rejects.toThrow('Revisá el mes.');
    expect((await db.query('select * from meses')).rows).toEqual([]);
  });
});

describe('agregar_extra', () => {
  it('crea un cargo para todos los activos, becados y sin tipo incluidos, con su concepto', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db, await tipo(db, 1000));
    const becado = await socio(db, await tipo(db, 0));
    const sinTipo = await socio(db);
    const baja = await socio(db, await tipo(db, 1000), 'baja');
    await habilitar(com, FUTURO);
    expect(await extra(com, FUTURO, 'Seguro', 500)).toBe(3);
    expect((await cargos(db, a)).map((c) => [c.concepto, c.monto])).toEqual([
      ['Cuota marzo 2099', '1000.00'],
      ['Seguro', '500.00'],
    ]);
    expect((await cargos(db, becado)).map((c) => c.concepto)).toEqual(['Seguro']);
    expect((await cargos(db, sinTipo)).map((c) => c.concepto)).toEqual(['Seguro']);
    expect(await cargos(db, baja)).toEqual([]);
    expect((await actividad(db, com)).map((x) => x.tipo)).toEqual(['mes_habilitado', 'extra_agregado']);
  });

  it('el mismo concepto dos veces en el mes da error y no duplica; en otro mes se puede', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db, await tipo(db, 1000));
    await habilitar(com, FUTURO);
    await habilitar(com, '2099-04-01');
    await extra(com, FUTURO, 'Seguro', 500);
    await expect(extra(com, FUTURO, 'Seguro', 700)).rejects.toThrow('Ese extra ya está cargado en ese mes.');
    for (const parecido of ['seguro', ' SEGURO  ']) {
      await expect(extra(com, FUTURO, parecido, 700)).rejects.toThrow('Ese extra ya está cargado en ese mes.');
    }
    expect(await cargos(db, a)).toHaveLength(3);
    await extra(com, '2099-04-01', 'Seguro', 500);
    expect(await cargos(db, a)).toHaveLength(4);
  });

  it('falla si el mes no está habilitado o si concepto y monto no sirven', async () => {
    const com = await usuario(db, ['comision']);
    await expect(extra(com, FUTURO, 'Seguro', 500)).rejects.toThrow('Ese mes todavía no está habilitado.');
    await habilitar(com, FUTURO);
    await expect(extra(com, FUTURO, '  ', 500)).rejects.toThrow('Revisá el concepto.');
    await expect(extra(com, FUTURO, 'x'.repeat(61), 500)).rejects.toThrow('Revisá el concepto.');
    for (const monto of [0, -5, 10.123, 1e10]) {
      await expect(extra(com, FUTURO, 'Seguro', monto)).rejects.toThrow('Revisá el monto.');
    }
    expect((await db.query('select * from extras')).rows).toEqual([]);
  });
});

describe('cargos de los meses ya habilitados', () => {
  async function conMeses() {
    const com = await usuario(db, ['comision']);
    await socio(db, await tipo(db, 1000)); // hace falta un activo para que habilitar no sea vacío
    await habilitar(com, FUTURO);
    await habilitar(com, VENCIDO);
    await extra(com, FUTURO, 'Seguro', 500);
    return com;
  }

  it('aprobar un socio le da los cargos de los meses que no vencieron, no los viejos', async () => {
    const com = await conMeses();
    const nuevo = await socio(db, null, 'pendiente');
    await como(db, com, 'select aprobar_chico($1, $2, $3)', [nuevo, await categoria(db), await tipo(db, 800)]);
    expect((await cargos(db, nuevo)).map((c) => [c.concepto, c.monto])).toEqual([
      ['Cuota marzo 2099', '800.00'],
      ['Seguro', '500.00'],
    ]);
  });

  it('asignar el tipo de cuota hace lo mismo, y repetirlo no duplica', async () => {
    const com = await conMeses();
    const a = await socio(db);
    const t = await tipo(db, 900);
    await como(db, com, 'select asignar_tipo_cuota($1, $2)', [a, t]);
    await como(db, com, 'select asignar_tipo_cuota($1, $2)', [a, t]);
    expect((await cargos(db, a)).map((c) => [c.concepto, c.monto])).toEqual([
      ['Cuota marzo 2099', '900.00'],
      ['Seguro', '500.00'],
    ]);
  });

  it('un tipo becado solo recibe los extras', async () => {
    const com = await conMeses();
    const a = await socio(db);
    await como(db, com, 'select asignar_tipo_cuota($1, $2)', [a, await tipo(db, 0)]);
    expect((await cargos(db, a)).map((c) => c.concepto)).toEqual(['Seguro']);
  });

  it('importar el padrón da cargos al socio nuevo y al pendiente que pasa a activo, no a los meses viejos', async () => {
    const com = await conMeses();
    const t = await tipo(db, 700);
    const { rows } = await db.query<{ nombre: string }>('select nombre from tipos_cuota where id = $1', [t]);
    const pendiente = (await insertarChico(db, '70000002', { estado: 'pendiente' })).id;
    const fila = (dni: string) => ({ dni, nombre: 'Ana', apellido: 'Gómez', fecha_nacimiento: '2012-05-05', tipo_cuota: rows[0].nombre });
    await como(db, com, 'select importar_padron($1::jsonb, true)', [JSON.stringify([fila('70000001'), fila('70000002')])]);
    const { rows: nuevo } = await db.query<{ id: string }>('select id from chicos where dni_final = $1', ['001']);
    const esperado = [
      ['Cuota marzo 2099', '700.00'],
      ['Seguro', '500.00'],
    ];
    expect((await cargos(db, nuevo[0].id)).map((c) => [c.concepto, c.monto])).toEqual(esperado);
    expect((await db.query('select estado from chicos where id = $1', [pendiente])).rows).toEqual([{ estado: 'activo' }]);
    expect((await cargos(db, pendiente)).map((c) => [c.concepto, c.monto])).toEqual(esperado);
  });

  it('un mes que vence hoy sí genera cargo al asignar tipo; uno que venció ayer no', async () => {
    const com = await usuario(db, ['comision']);
    await db.query(`insert into meses (periodo, vence) values ('2098-01-01', current_date), ('2098-02-01', current_date - 1)`);
    const a = await socio(db);
    await como(db, com, 'select asignar_tipo_cuota($1, $2)', [a, await tipo(db, 1000)]);
    expect((await cargos(db, a)).map((c) => c.concepto)).toEqual(['Cuota enero 2098']);
  });

  it('aprobar un socio con un mes que vence hoy le da la cuota y el extra; con uno que venció ayer, no', async () => {
    const com = await usuario(db, ['comision']);
    await db.query(`insert into meses (periodo, vence) values ('2098-03-01', current_date), ('2098-04-01', current_date - 1)`);
    await db.query(`insert into extras (periodo, concepto, monto) values ('2098-03-01', 'Seguro hoy', 500), ('2098-04-01', 'Seguro ayer', 500)`);
    const p = await socio(db, null, 'pendiente');
    await como(db, com, 'select aprobar_chico($1, $2, $3)', [p, await categoria(db), await tipo(db, 1000)]);
    expect((await cargos(db, p)).map((c) => c.concepto)).toEqual(['Cuota marzo 2098', 'Seguro hoy']);
  });
});

describe('guardar_tipo_cuota', () => {
  const guardar = (u: string, id: number, monto: number) =>
    como(db, u, 'select guardar_tipo_cuota($1, $2, $3, true)', [id, `Nuevo ${monto}`, monto]);

  it('al pasar de becado a pago, sus socios activos reciben la cuota de los meses no vencidos', async () => {
    const com = await usuario(db, ['comision']);
    const becado = await tipo(db, 0);
    const a = await socio(db, becado);
    const baja = await socio(db, becado, 'baja');
    await db.query(`insert into meses (periodo, vence) values ('2098-05-01', current_date + 5), ('2098-06-01', current_date - 1)`);
    await guardar(com, becado, 1200);
    expect((await cargos(db, a)).map((c) => [c.concepto, c.monto])).toEqual([['Cuota mayo 2098', '1200.00']]);
    expect(await cargos(db, baja)).toEqual([]);
  });

  it('cambiar el monto de un tipo que ya cobraba no toca los cargos creados', async () => {
    const com = await usuario(db, ['comision']);
    const t = await tipo(db, 1000);
    const a = await socio(db, t);
    await como(db, com, 'select habilitar_mes($1)', [FUTURO]);
    await guardar(com, t, 3000);
    expect((await cargos(db, a)).map((c) => c.monto)).toEqual(['1000.00']);
  });
});

describe('turno único de los cargos', () => {
  // Con un solo turno, una transacción que genera cargos espera a la otra y después ve lo que esa confirmó.
  async function tomaElTurno(sql: string, params: unknown[], aal = 'aal2') {
    const com = await usuario(db, ['comision']);
    return db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: com, role: 'authenticated', aal })]);
      await tx.query(sql, params);
      const { rows } = await tx.query<{ n: number }>(`select count(*)::int as n from pg_locks where locktype = 'advisory' and granted`);
      return rows[0].n;
    });
  }

  it('habilitar_mes, agregar_extra, asignar_tipo_cuota, aprobar_chico y dar_de_baja lo toman', async () => {
    const a = await socio(db, await tipo(db, 1000));
    expect(await tomaElTurno('select habilitar_mes($1)', [FUTURO])).toBeGreaterThan(0);
    expect(await tomaElTurno('select agregar_extra($1, $2, $3)', [FUTURO, 'Seguro', 500])).toBeGreaterThan(0);
    expect(await tomaElTurno('select asignar_tipo_cuota($1, $2)', [a, await tipo(db, 900)])).toBeGreaterThan(0);
    expect(await tomaElTurno('select dar_de_baja($1)', [a])).toBeGreaterThan(0);
    const p = await socio(db, null, 'pendiente');
    expect(await tomaElTurno('select aprobar_chico($1, $2, $3)', [p, await categoria(db), await tipo(db, 900)])).toBeGreaterThan(0);
  });
});

describe('permisos', () => {
  it('familia, store, anon y comisión con aal1 no ejecutan ni leen nada', async () => {
    const llamadas: [string, unknown[]][] = [
      ['select habilitar_mes($1)', [FUTURO]],
      ['select agregar_extra($1, $2, $3)', [FUTURO, 'Otro', 500]],
    ];
    const com = await usuario(db, ['comision']);
    await socio(db, await tipo(db, 1000));
    await habilitar(com, FUTURO);
    await extra(com, FUTURO, 'Seguro', 500);
    for (const [sql, params] of llamadas) {
      for (const u of [await usuario(db), await usuario(db, ['store'])]) {
        await expect(como(db, u, sql, params)).rejects.toThrow(SIN_PERMISO);
      }
      await expect(como(db, com, sql, params, 'aal1')).rejects.toThrow(SIN_PERMISO);
      await expect(como(db, null, sql, params)).rejects.toThrow(/permission denied/);
    }
    for (const tabla of ['meses', 'extras', 'cargos']) {
      for (const u of [await usuario(db), await usuario(db, ['store'])]) {
        expect(await como(db, u, `select * from ${tabla}`)).toEqual([]);
      }
      expect(await como(db, com, `select * from ${tabla}`, [], 'aal1')).toEqual([]);
      await expect(como(db, null, `select * from ${tabla}`)).rejects.toThrow(/permission denied/);
      expect((await como(db, com, `select * from ${tabla}`)).length).toBeGreaterThan(0);
    }
  });

  it('nadie escribe las tablas directo ni llama a generar_cargos_pendientes', async () => {
    const com = await usuario(db, ['comision']);
    await expect(como(db, com, `insert into meses (periodo, vence) values ('2099-05-01', '2099-05-10')`)).rejects.toThrow(/permission denied/);
    await expect(como(db, com, `update cargos set estado = 'pagado'`)).rejects.toThrow(/permission denied/);
    await expect(como(db, com, `insert into pagos (chico_id, medio, cobro, total) values ($1, 'efectivo', 'comision', 1)`, [await socio(db)])).rejects.toThrow(/permission denied/);
    await expect(como(db, com, 'select generar_cargos_pendientes($1)', [await socio(db)])).rejects.toThrow(/permission denied/);
  });
});
