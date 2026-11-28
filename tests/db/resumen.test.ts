import type { PGlite } from '@electric-sql/pglite';

import { como, limpiar, SIN_PERMISO, socio, tipo, usuario } from './cuotas-fixtures';
import { nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => limpiar(db));

const VENCIDO_A = '2000-03-10';
const VENCIDO_B = '2000-04-10';
const VENCIDO_C = '2000-05-10';
const FUTURO_A = '2099-03-10';

async function mes(periodo: string, vence: string) {
  await db.query('insert into meses (periodo, vence) values ($1, $2) on conflict do nothing', [periodo, vence]);
}

// Un cargo de la cuota (sin extra) o de un extra del mes.
async function cargo(chico: string, periodo: string, vence: string, monto: number, estado = 'pendiente', extra?: string) {
  await mes(periodo, vence);
  let extraId: number | null = null;
  if (extra) {
    const { rows } = await db.query<{ id: number }>(
      'insert into extras (periodo, concepto, monto) values ($1, $2, $3) returning id',
      [periodo, extra, monto],
    );
    extraId = rows[0].id;
  }
  await db.query(
    'insert into cargos (chico_id, periodo, extra_id, concepto, monto, vence, estado) values ($1, $2, $3, $4, $5, $6, $7)',
    [chico, periodo, extraId, extra ?? 'Cuota', monto, vence, estado],
  );
}

async function pago(chico: string, medio: string, cobro: string, total: number, { devolver = false, cuando = 'now()' } = {}) {
  await db.query(
    `insert into pagos (chico_id, medio, cobro, total, a_devolver, creado_en) values ($1, $2, $3, $4, $5, ${cuando})`,
    [chico, medio, cobro, total, devolver],
  );
}

type Resumen = {
  esperado: string;
  cobrado: string;
  cobrado_efectivo: string;
  cobrado_mp: string;
  cobrado_store: string;
  socios_deben: number;
  pendientes_aprobacion: number;
};
// Los montos llegan como texto ('1000.00'): se comparan como números.
const resumen = (u: string, mesPedido: string | null = null, aal = 'aal2') =>
  como<Resumen>(db, u, 'select * from resumen_cobranza($1)', [mesPedido], aal).then(([r]) => ({
    ...r,
    esperado: Number(r.esperado),
    cobrado: Number(r.cobrado),
    cobrado_efectivo: Number(r.cobrado_efectivo),
    cobrado_mp: Number(r.cobrado_mp),
    cobrado_store: Number(r.cobrado_store),
  }));

describe('resumen_cobranza', () => {
  it('un mes sin habilitar y sin pagos da ceros, no errores', async () => {
    const com = await usuario(db, ['comision']);
    expect(await resumen(com, '2077-01-01')).toEqual({
      esperado: 0,
      cobrado: 0,
      cobrado_efectivo: 0,
      cobrado_mp: 0,
      cobrado_store: 0,
      socios_deben: 0,
      pendientes_aprobacion: 0,
    });
    // también sin p_mes (el mes actual) y con la base vacía
    expect((await resumen(com)).cobrado).toBe(0);
  });

  it('esperado suma los cargos del mes sin los perdonados', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    const b = await socio(db);
    await cargo(a, '2099-03-01', FUTURO_A, 1000);
    await cargo(b, '2099-03-01', FUTURO_A, 1000, 'pagado');
    await cargo(a, '2099-03-01', FUTURO_A, 500, 'pendiente', 'Seguro');
    await cargo(b, '2099-03-01', FUTURO_A, 500, 'perdonado', 'Rifa');
    await cargo(a, '2099-04-01', '2099-04-10', 7000);
    expect((await resumen(com, '2099-03-01')).esperado).toBe(2500);
    // cualquier día del mes sirve
    expect((await resumen(com, '2099-03-17')).esperado).toBe(2500);
  });

  it('esperado cuenta lo pagado de cualquiera y lo pendiente solo de socios activos', async () => {
    const com = await usuario(db, ['comision']);
    const activo = await socio(db);
    const baja = await socio(db, null, 'baja');
    await cargo(activo, '2099-03-01', FUTURO_A, 1000);
    await cargo(baja, '2099-03-01', FUTURO_A, 400); // pendiente de una baja: nadie lo va a pagar
    await cargo(baja, '2099-03-01', FUTURO_A, 50, 'pagado', 'Seguro'); // pagó antes de la baja: cuenta
    expect((await resumen(com, '2099-03-01')).esperado).toBe(1050);
  });

  it('cobrado no cuenta un pago de Mercado Pago que después se devolvió o tuvo contracargo', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    await db.query(
      "insert into pagos (chico_id, medio, cobro, total, pago_mp_id, creado_en) values ($1, 'mercadopago', 'familia', 4000, 'mp-1', '2099-03-07 15:00+00'), ($1, 'mercadopago', 'familia', 500, 'mp-2', '2099-03-07 16:00+00')",
      [a],
    );
    await db.query("insert into actividad (tipo, detalle) values ('pago_mp_devuelto', $1)", [{ pago_mp_id: 'mp-1', estado: 'refunded' }]);
    expect(await resumen(com, '2099-03-01')).toMatchObject({ cobrado: 500, cobrado_mp: 500 });
  });

  it('cobrado suma los pagos del mes por medio y quién cobró; un pago a devolver no suma', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    await pago(a, 'efectivo', 'comision', 1000, { cuando: "'2099-03-05 15:00+00'" });
    await pago(a, 'efectivo', 'store', 2000, { cuando: "'2099-03-06 15:00+00'" });
    await pago(a, 'mercadopago', 'familia', 4000, { cuando: "'2099-03-07 15:00+00'" });
    await pago(a, 'mercadopago', 'familia', 8000, { cuando: "'2099-03-08 15:00+00'", devolver: true });
    await pago(a, 'efectivo', 'store', 16000, { cuando: "'2099-04-02 15:00+00'" });
    expect(await resumen(com, '2099-03-01')).toMatchObject({
      cobrado: 7000,
      cobrado_efectivo: 3000,
      cobrado_mp: 4000,
      cobrado_store: 2000,
    });
  });

  it('el mes se corta a la medianoche de Argentina, no de UTC', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    // 2099-04-01 01:30 UTC es el 31/03 22:30 en Argentina: es de marzo
    await pago(a, 'efectivo', 'comision', 100, { cuando: "'2099-04-01 01:30+00'" });
    // 2099-04-01 03:30 UTC es el 1/04 00:30 en Argentina: es de abril
    await pago(a, 'efectivo', 'comision', 10, { cuando: "'2099-04-01 03:30+00'" });
    expect((await resumen(com, '2099-03-01')).cobrado).toBe(100);
    expect((await resumen(com, '2099-04-01')).cobrado).toBe(10);
  });

  it('sin p_mes toma el mes actual', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    await pago(a, 'efectivo', 'comision', 300);
    expect((await resumen(com)).cobrado).toBe(300);
  });

  it('socios_deben cuenta socios con algún cargo vencido pendiente, una sola vez cada uno', async () => {
    const com = await usuario(db, ['comision']);
    const debe = await socio(db);
    const aDia = await socio(db);
    const futuro = await socio(db);
    const perdonado = await socio(db);
    await cargo(debe, '2000-03-01', VENCIDO_A, 100);
    await cargo(debe, '2000-03-01', VENCIDO_A, 50, 'pendiente', 'Seguro');
    await cargo(aDia, '2000-03-01', VENCIDO_A, 100, 'pagado');
    await cargo(futuro, '2099-03-01', FUTURO_A, 100);
    await cargo(perdonado, '2000-03-01', VENCIDO_A, 100, 'perdonado', 'Rifa');
    expect((await resumen(com, '2099-03-01')).socios_deben).toBe(1);
  });

  it('pendientes_aprobacion cuenta lo de pendientes() para la comisión y es 0 para el store', async () => {
    const com = await usuario(db, ['comision']);
    const store = await usuario(db, ['store']);
    await socio(db, null, 'pendiente');
    await socio(db, null, 'pendiente');
    expect((await resumen(com)).pendientes_aprobacion).toBe(2);
    expect((await resumen(store, null, 'aal1')).pendientes_aprobacion).toBe(0);
  });

  it('el store puede; una familia y la comisión sin dos pasos no', async () => {
    const store = await usuario(db, ['store']);
    const familia = await usuario(db);
    const com = await usuario(db, ['comision']);
    expect(await resumen(store, null, 'aal1')).toBeDefined();
    await expect(resumen(familia)).rejects.toThrow(SIN_PERMISO);
    await expect(resumen(com, null, 'aal1')).rejects.toThrow(SIN_PERMISO);
  });
});

type Moroso = { chico_id: string; numero_socio: number; apellido: string; nombre: string; categoria: string | null; meses: number; total: string; desde: Date };
const morosos = (u: string, grupo: string | null = null, aal = 'aal2') =>
  como<Moroso>(db, u, 'select * from morosos($1)', [grupo], aal);
const morosidad = (u: string, aal = 'aal2') =>
  como<{ meses_adeudados: string; socios: number; total: string }>(db, u, 'select * from morosidad()', [], aal).then((filas) =>
    filas.map((f) => ({ ...f, total: Number(f.total) })),
  );

describe('morosidad y morosos', () => {
  it('un socio con la cuota y un extra del mismo mes vencidos debe 1 mes, no 2', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    await cargo(a, '2000-03-01', VENCIDO_A, 1000);
    await cargo(a, '2000-03-01', VENCIDO_A, 500, 'pendiente', 'Seguro');
    expect(await morosidad(com)).toEqual([
      { meses_adeudados: '1', socios: 1, total: 1500 },
      { meses_adeudados: '2', socios: 0, total: 0 },
      { meses_adeudados: '3+', socios: 0, total: 0 },
    ]);
    const m = await morosos(com);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ meses: 1 });
    expect(Number(m[0].total)).toBe(1500);
  });

  it('agrupa en 1, 2 y 3+ meses; no cuenta lo perdonado, lo pagado, lo que todavía no venció ni las bajas', async () => {
    const com = await usuario(db, ['comision']);
    const uno = await socio(db);
    const dos = await socio(db);
    const tres = await socio(db);
    const perdonado = await socio(db);
    const futuro = await socio(db);
    const baja = await socio(db, null, 'baja');
    await cargo(uno, '2000-03-01', VENCIDO_A, 100);
    await cargo(dos, '2000-03-01', VENCIDO_A, 100);
    await cargo(dos, '2000-04-01', VENCIDO_B, 100);
    await cargo(tres, '2000-03-01', VENCIDO_A, 100);
    await cargo(tres, '2000-04-01', VENCIDO_B, 100);
    await cargo(tres, '2000-05-01', VENCIDO_C, 100);
    await cargo(tres, '2099-03-01', FUTURO_A, 100);
    await cargo(perdonado, '2000-03-01', VENCIDO_A, 100, 'perdonado');
    await cargo(futuro, '2099-03-01', FUTURO_A, 100);
    await cargo(baja, '2000-03-01', VENCIDO_A, 100);
    expect(await morosidad(com)).toEqual([
      { meses_adeudados: '1', socios: 1, total: 100 },
      { meses_adeudados: '2', socios: 1, total: 200 },
      { meses_adeudados: '3+', socios: 1, total: 300 },
    ]);
    expect((await morosos(com)).map((x) => x.meses)).toEqual([3, 2, 1]);
    expect((await morosos(com, '2')).map((x) => x.chico_id)).toEqual([dos]);
    expect((await morosos(com, '3+')).map((x) => x.chico_id)).toEqual([tres]);
  });

  it('morosos trae desde cuándo debe, categoría y número de socio, sin DNI', async () => {
    const com = await usuario(db, ['comision']);
    const a = await socio(db);
    const { rows: cat } = await db.query<{ id: number }>("insert into categorias (nombre) values ('2016 X') returning id");
    await db.query('update chicos set categoria_id = $1 where id = $2', [cat[0].id, a]);
    await cargo(a, '2000-04-01', VENCIDO_B, 100);
    await cargo(a, '2000-03-01', VENCIDO_A, 100);
    const [m] = await morosos(com);
    expect(m.categoria).toBe('2016 X');
    expect(m.desde.toISOString().slice(0, 10)).toBe('2000-03-01');
    expect(Object.keys(m).sort()).toEqual(['apellido', 'categoria', 'chico_id', 'desde', 'meses', 'nombre', 'numero_socio', 'total']);
  });

  it('un grupo que no existe avisa', async () => {
    const com = await usuario(db, ['comision']);
    await expect(morosos(com, '7')).rejects.toThrow('Elegí 1, 2 o 3+ meses.');
  });

  it('el store puede; una familia y la comisión sin dos pasos no', async () => {
    const store = await usuario(db, ['store']);
    const familia = await usuario(db);
    const com = await usuario(db, ['comision']);
    expect(await morosidad(store, 'aal1')).toHaveLength(3);
    expect(await morosos(store, null, 'aal1')).toEqual([]);
    await expect(morosidad(familia)).rejects.toThrow(SIN_PERMISO);
    await expect(morosidad(com, 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(morosos(familia)).rejects.toThrow(SIN_PERMISO);
    await expect(morosos(com, null, 'aal1')).rejects.toThrow(SIN_PERMISO);
  });
});
