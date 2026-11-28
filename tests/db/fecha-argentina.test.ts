import type { PGlite } from '@electric-sql/pglite';

import { como, limpiar, socio, tipo, usuario, vincular } from './cuotas-fixtures';
import { nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => limpiar(db));

// "Hoy" es el de Argentina: un cargo que vence hoy todavía no es deuda, uno que venció ayer sí.
async function cargoQueVence(chico: string, diasDesdeHoy: number) {
  const { rows } = await db.query<{ d: string }>("select (hoy_ar() + $1::int)::text as d", [diasDesdeHoy]);
  const vence = rows[0].d;
  await db.query('insert into meses (periodo, vence) values (date_trunc(\'month\', $1::date), $1) on conflict do nothing', [vence]);
  await db.query("insert into cargos (chico_id, periodo, concepto, monto, vence) values ($1, date_trunc('month', $2::date), 'Cuota', 100, $2)", [chico, vence]);
}

it('ninguna función que compara vencimientos usa current_date', async () => {
  const { rows } = await db.query<{ proname: string }>(
    "select proname from pg_proc where proname in ('generar_cargos_pendientes', 'estado_socios', 'mis_chicos') and prosrc like '%current_date%'",
  );
  expect(rows).toEqual([]);
});

it('estado_socios y mis_chicos: lo que vence hoy no es deuda, lo de ayer sí', async () => {
  const store = await usuario(db, ['store']);
  const familia = await usuario(db);
  const hoy = await socio(db);
  const ayer = await socio(db);
  await vincular(db, familia, hoy);
  await vincular(db, familia, ayer);
  await cargoQueVence(hoy, 0);
  await cargoQueVence(ayer, -1);
  const lista = await como<{ chico_id: string; debe: boolean }>(db, store, 'select chico_id, debe from estado_socios()', [], 'aal1');
  expect(lista.find((s) => s.chico_id === hoy)?.debe).toBe(false);
  expect(lista.find((s) => s.chico_id === ayer)?.debe).toBe(true);
  const mis = await como<{ chico_id: string; debe: boolean }>(db, familia, 'select chico_id, debe from mis_chicos()', [], 'aal1');
  expect(mis.find((s) => s.chico_id === hoy)?.debe).toBe(false);
  expect(mis.find((s) => s.chico_id === ayer)?.debe).toBe(true);
});

it('el resumen, la morosidad y la lista coinciden en quién debe', async () => {
  const com = await usuario(db, ['comision']);
  const hoy = await socio(db);
  const ayer = await socio(db);
  await cargoQueVence(hoy, 0);
  await cargoQueVence(ayer, -1);
  const [r] = await como<{ socios_deben: number }>(db, com, 'select socios_deben from resumen_cobranza()');
  expect(r.socios_deben).toBe(1);
  const m = await como<{ chico_id: string }>(db, com, 'select chico_id from morosos()');
  expect(m.map((x) => x.chico_id)).toEqual([ayer]);
});

it('generar_cargos_pendientes crea el cargo del mes que vence hoy', async () => {
  const t = await tipo(db, 1000);
  const a = await socio(db, t);
  await db.query("insert into meses (periodo, vence) select date_trunc('month', hoy_ar()), hoy_ar()");
  await db.query('select generar_cargos_pendientes($1)', [a]);
  const { rows } = await db.query('select 1 from cargos where chico_id = $1', [a]);
  expect(rows).toHaveLength(1);
});
