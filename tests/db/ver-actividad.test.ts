import type { PGlite } from '@electric-sql/pglite';

import { como, SIN_PERMISO, usuario } from './cuotas-fixtures';
import { insertarChico, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

type Fila = { id: string; fecha: Date; persona: string; tipo: string; detalle: Record<string, unknown> };
const ver = (u: string, args: Record<string, unknown> = {}, aal = 'aal2') =>
  como<Fila>(
    db,
    u,
    'select * from ver_actividad($1, $2, $3, $4, $5)',
    [args.persona ?? null, args.tipo ?? null, args.desde ?? null, args.hasta ?? null, args.limite ?? 200],
    aal,
  );

async function anotar(actor: string | null, tipo: string, detalle: object = {}, cuando = 'now()') {
  await db.query(`insert into actividad (actor_id, tipo, detalle, creado_en) values ($1, $2, $3, ${cuando})`, [actor, tipo, detalle]);
}

describe('ver_actividad', () => {
  it('trae lo más nuevo primero, con el mail de quien lo hizo o Sistema', async () => {
    const com = await usuario(db, ['comision']);
    const otro = await usuario(db);
    await anotar(otro, 'chico_cargado', {}, "'2099-03-01 15:00+00'");
    await anotar(null, 'mes_habilitado', {}, "'2099-03-02 15:00+00'");
    await anotar(com, 'reglamento_publicado', {}, "'2099-03-03 15:00+00'");
    const filas = await ver(com, { desde: '2099-03-01' });
    expect(filas.map((f) => f.tipo)).toEqual(['reglamento_publicado', 'mes_habilitado', 'chico_cargado']);
    expect(filas[1].persona).toBe('Sistema');
    expect(filas[0].persona).toMatch(/^u\d+@test\.com$/);
  });

  it('filtra por persona, tipo y fechas (día de Argentina)', async () => {
    const com = await usuario(db, ['comision']);
    const a = await usuario(db);
    const b = await usuario(db);
    await anotar(a, 'cobro_efectivo', {}, "'2098-05-10 01:00+00'"); // 9/05 22:00 en Argentina
    await anotar(a, 'cobro_efectivo', {}, "'2098-05-10 12:00+00'");
    await anotar(b, 'deuda_perdonada', {}, "'2098-05-10 12:00+00'");
    await anotar(b, 'cobro_efectivo', {}, "'2098-05-20 12:00+00'");
    const soloA = await ver(com, { persona: a });
    expect(soloA.map((f) => f.tipo)).toEqual(['cobro_efectivo', 'cobro_efectivo']);
    expect((await ver(com, { tipo: 'deuda_perdonada', desde: '2098-01-01' })).map((f) => f.persona)).toHaveLength(1);
    expect(await ver(com, { desde: '2098-05-10', hasta: '2098-05-10' })).toHaveLength(2);
    expect(await ver(com, { desde: '2098-05-09', hasta: '2098-05-09' })).toHaveLength(1);
    expect(await ver(com, { persona: b, tipo: 'cobro_efectivo' })).toHaveLength(1);
  });

  it('el límite máximo es 1000', async () => {
    const com = await usuario(db, ['comision']);
    await db.query("insert into actividad (tipo, creado_en) select 'masivo', timestamptz '2097-01-01' + g * interval '1 second' from generate_series(1, 1005) g");
    expect(await ver(com, { tipo: 'masivo', limite: 5000 })).toHaveLength(1000);
    expect(await ver(com, { tipo: 'masivo', limite: 3 })).toHaveLength(3);
    expect(await ver(com, { tipo: 'masivo', limite: null })).toHaveLength(200);
    expect(await ver(com, { tipo: 'masivo', limite: 0 })).toHaveLength(1);
  });

  it('suma el nombre del chico al detalle, y ningún tipo existente guarda un DNI', async () => {
    const com = await usuario(db, ['comision']);
    const c = await insertarChico(db, '45123456', { nombre: 'Juan', apellido: 'Pérez' });
    await anotar(com, 'cobro_efectivo', { chico_id: c.id, total: 15000 });
    const [f] = await ver(com, { persona: com, tipo: 'cobro_efectivo' });
    expect(f.detalle).toMatchObject({ total: 15000, chico: 'Pérez, Juan' });
    expect(JSON.stringify(f.detalle)).not.toContain('45123456');
  });

  it('no tiene problema con un chico_id que no es un id', async () => {
    const com = await usuario(db, ['comision']);
    await anotar(com, 'raro', { chico_id: 'no-es-un-uuid' });
    expect((await ver(com, { persona: com, tipo: 'raro' }))[0].detalle).toEqual({ chico_id: 'no-es-un-uuid' });
  });

  it('familia, store y comisión sin dos pasos no pueden', async () => {
    const familia = await usuario(db);
    const store = await usuario(db, ['store']);
    const com = await usuario(db, ['comision']);
    for (const [u, aal] of [[familia, 'aal2'], [store, 'aal1'], [com, 'aal1']]) {
      await expect(ver(u, {}, aal)).rejects.toThrow(SIN_PERMISO);
      await expect(como(db, u, 'select * from tipos_actividad()', [], aal)).rejects.toThrow(SIN_PERMISO);
      await expect(como(db, u, 'select * from personas_actividad()', [], aal)).rejects.toThrow(SIN_PERMISO);
    }
  });

  it('anon no llega a la función', async () => {
    await expect(como(db, null, 'select * from ver_actividad()')).rejects.toThrow(/permission denied/);
  });
});

describe('tipos_actividad y personas_actividad', () => {
  it('lista cada tipo una vez, ordenado', async () => {
    const com = await usuario(db, ['comision']);
    await anotar(com, 'zzz_tipo');
    await anotar(com, 'zzz_tipo');
    await anotar(com, 'aaa_tipo');
    const tipos = (await como<{ tipo: string }>(db, com, 'select * from tipos_actividad()')).map((t) => t.tipo);
    expect(tipos).toEqual([...new Set(tipos)].sort());
    expect(tipos.filter((t) => t === 'zzz_tipo')).toHaveLength(1);
    expect(tipos).toContain('aaa_tipo');
  });

  it('lista solo a quienes hicieron algo y tienen o tuvieron un rol, no a las familias', async () => {
    const com = await usuario(db, ['comision']);
    const store = await usuario(db, ['store']);
    const sinNada = await usuario(db, ['store']);
    const familia = await usuario(db);
    const exStore = await usuario(db);
    await anotar(com, 'prueba');
    await anotar(store, 'prueba');
    await anotar(familia, 'reglamento_aceptado');
    await anotar(exStore, 'prueba');
    await anotar(com, 'rol_quitado', { usuario_id: exStore, rol: 'store' });
    const ids = (await como<{ id: string }>(db, com, 'select * from personas_actividad()')).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([com, store, exStore]));
    expect(ids).not.toContain(sinNada);
    expect(ids).not.toContain(familia);
  });
});

describe('el registro no se toca', () => {
  it('ni la comisión puede editar ni borrar', async () => {
    const com = await usuario(db, ['comision']);
    await anotar(com, 'intocable');
    await expect(como(db, com, "update actividad set tipo = 'x'")).rejects.toThrow(/permission denied/);
    await expect(como(db, com, 'delete from actividad')).rejects.toThrow(/permission denied/);
    await expect(db.query("update actividad set tipo = 'x'")).rejects.toThrow(/no se puede cambiar ni borrar/);
  });
});
