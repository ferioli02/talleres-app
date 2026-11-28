import type { PGlite } from '@electric-sql/pglite';

import { como, SIN_PERMISO, usuario } from './cuotas-fixtures';
import { comoServidor, nuevaBase } from './harness';

let db: PGlite;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

type Vigente = { version: number; texto: string; creado_en: Date; cambio_desde_que_acepte: boolean };
const vigente = (u: string | null) => como<Vigente>(db, u, 'select * from reglamento_vigente()');
const publicar = (u: string, texto: string, aal = 'aal2') =>
  como<{ v: number }>(db, u, 'select publicar_reglamento($1) as v', [texto], aal).then((r) => r[0].v);

// El reglamento es un registro que solo crece: estas pruebas van una detrás de otra sobre la misma base.
describe('reglamento', () => {
  it('sin versiones publicadas no hay reglamento vigente, tampoco para quien no tiene cuenta', async () => {
    expect(await vigente(null)).toEqual([]);
  });

  it('la comisión publica y la vigente es la última; anon también la lee', async () => {
    const com = await usuario(db, ['comision']);
    expect(await publicar(com, '  Versión uno  ')).toBe(1);
    expect(await publicar(com, 'Versión dos')).toBe(2);
    const [v] = await vigente(null);
    expect(v).toMatchObject({ version: 2, texto: 'Versión dos', cambio_desde_que_acepte: false });
    const { rows } = await db.query('select texto from reglamentos order by version');
    expect(rows).toEqual([{ texto: 'Versión uno' }, { texto: 'Versión dos' }]);
    const { rows: act } = await db.query('select tipo, detalle from actividad where actor_id = $1 order by id', [com]);
    expect(act).toEqual([
      { tipo: 'reglamento_publicado', detalle: { version: 1 } },
      { tipo: 'reglamento_publicado', detalle: { version: 2 } },
    ]);
  });

  it('no se cambia ni se borra, para nadie', async () => {
    const yo = await usuario(db, ['comision', 'admin']);
    await expect(db.query("update reglamentos set texto = 'x'")).rejects.toThrow(/no se puede cambiar ni borrar/);
    await expect(db.query('delete from reglamentos')).rejects.toThrow(/no se puede cambiar ni borrar/);
    await expect(db.query('truncate reglamentos')).rejects.toThrow(/no se puede cambiar ni borrar/);
    await expect(comoServidor(db, "update reglamentos set texto = 'x'")).rejects.toThrow(/permission denied/);
    await expect(comoServidor(db, 'delete from reglamentos')).rejects.toThrow(/permission denied/);
    await expect(como(db, yo, "update reglamentos set texto = 'x'")).rejects.toThrow(/permission denied/);
    await expect(como(db, yo, 'delete from reglamentos')).rejects.toThrow(/permission denied/);
    await expect(como(db, yo, 'insert into reglamentos (texto) values (\'x\')')).rejects.toThrow(/permission denied/);
    const { rows } = await db.query('select count(*)::int as n from reglamentos');
    expect(rows).toEqual([{ n: 2 }]);
  });

  it('la familia, el store y la comisión sin dos pasos no publican; el texto se valida', async () => {
    const familia = await usuario(db);
    const store = await usuario(db, ['store']);
    const com = await usuario(db, ['comision']);
    await expect(publicar(familia, 'x')).rejects.toThrow(SIN_PERMISO);
    await expect(publicar(store, 'x', 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(publicar(com, 'x', 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, null, "select publicar_reglamento('x')")).rejects.toThrow(/permission denied/);
    await expect(publicar(com, '   ')).rejects.toThrow('Escribí el reglamento');
    await expect(publicar(com, 'a'.repeat(20001))).rejects.toThrow('Escribí el reglamento');
    expect(await publicar(com, 'a'.repeat(20000))).toBe(3);
    await publicar(com, 'Versión cuatro');
  });

  it('el aviso es verdadero para quien aceptó antes de la última versión, hasta que la ve', async () => {
    const com = await usuario(db, ['comision']);
    const viejo = await usuario(db);
    const nuevo = await usuario(db);
    await db.query("update perfiles set acepto_reglamento_en = now() - interval '1 day' where id = $1", [viejo]);
    await db.query("update perfiles set acepto_reglamento_en = now() + interval '1 hour' where id = $1", [nuevo]);
    expect((await vigente(viejo))[0].cambio_desde_que_acepte).toBe(true);
    expect((await vigente(nuevo))[0].cambio_desde_que_acepte).toBe(false);
    // quien todavía no aceptó nada no ve el aviso: va a aceptar la vigente
    const sinAceptar = await usuario(db);
    expect((await vigente(sinAceptar))[0].cambio_desde_que_acepte).toBe(false);

    await como(db, viejo, 'select marcar_reglamento_visto()');
    expect((await vigente(viejo))[0].cambio_desde_que_acepte).toBe(false);
    const { rows } = await db.query<{ vio_reglamento_version: number }>('select vio_reglamento_version from perfiles where id = $1', [viejo]);
    expect(rows[0].vio_reglamento_version).toBe((await vigente(viejo))[0].version);

    // una versión nueva vuelve a avisar, sin pedir otra aceptación
    await publicar(com, 'Versión cinco');
    expect((await vigente(viejo))[0].cambio_desde_que_acepte).toBe(true);
    const { rows: acepto } = await db.query<{ acepto_reglamento_en: Date | null }>('select acepto_reglamento_en from perfiles where id = $1', [viejo]);
    expect(acepto[0].acepto_reglamento_en).not.toBeNull();
  });

  it('marcar como visto solo toca el propio perfil y un usuario bloqueado no puede', async () => {
    const yo = await usuario(db);
    const otro = await usuario(db);
    await como(db, yo, 'select marcar_reglamento_visto()');
    const { rows } = await db.query<{ id: string; v: number | null }>('select id, vio_reglamento_version as v from perfiles where id in ($1, $2)', [yo, otro]);
    expect(rows.find((r) => r.id === yo)?.v).not.toBeNull();
    expect(rows.find((r) => r.id === otro)?.v).toBeNull();
    await db.query('update perfiles set bloqueado = true where id = $1', [otro]);
    await expect(como(db, otro, 'select marcar_reglamento_visto()')).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, null, 'select marcar_reglamento_visto()')).rejects.toThrow(/permission denied/);
  });

  it('la comisión ve las versiones con fecha y quién; la familia no', async () => {
    const com = await usuario(db, ['comision']);
    const familia = await usuario(db);
    const filas = await como<{ version: number; quien: string }>(db, com, 'select * from versiones_reglamento()');
    expect(filas.map((f) => f.version)).toEqual([5, 4, 3, 2, 1]);
    expect(filas[0].quien).toBeTruthy();
    await expect(como(db, familia, 'select * from versiones_reglamento()')).rejects.toThrow(SIN_PERMISO);
  });
});

const datos = (u: string | null) => como<{ clave: string; valor: string }>(db, u, 'select * from datos_club()');
const guardar = (u: string, clave: string, valor: string, aal = 'aal2') =>
  como(db, u, 'select guardar_dato_club($1, $2)', [clave, valor], aal);

describe('datos del club', () => {
  it('la comisión guarda y cambia; cualquiera, incluso sin cuenta, los lee', async () => {
    const com = await usuario(db, ['comision']);
    expect(await datos(null)).toEqual([]);
    await guardar(com, 'whatsapp_club', ' 221 555-0000 ');
    await guardar(com, 'cobertura_medica', 'Emergencias SA');
    await guardar(com, 'whatsapp_club', '221 555-1111');
    // con sesión se ven todos; sin sesión, solo el WhatsApp y el aviso de uso de datos
    await guardar(com, 'contacto_seguro', 'Lucía, 221 444-0000');
    await guardar(com, 'telefono_cobertura', '0800 333');
    expect(await datos(com)).toEqual([
      { clave: 'cobertura_medica', valor: 'Emergencias SA' },
      { clave: 'contacto_seguro', valor: 'Lucía, 221 444-0000' },
      { clave: 'telefono_cobertura', valor: '0800 333' },
      { clave: 'whatsapp_club', valor: '221 555-1111' },
    ]);
    expect(await datos(null)).toEqual([{ clave: 'whatsapp_club', valor: '221 555-1111' }]);
    await guardar(com, 'contacto_seguro', '');
    await guardar(com, 'telefono_cobertura', '');
    const { rows } = await db.query<{ detalle: Record<string, unknown> }>(
      "select detalle from actividad where actor_id = $1 and tipo = 'dato_club_guardado' order by id",
      [com],
    );
    expect(rows[0].detalle).toEqual({ clave: 'whatsapp_club', borrado: false });
  });

  it('un valor vacío borra el dato', async () => {
    const com = await usuario(db, ['comision']);
    await guardar(com, 'cobertura_medica', '  ');
    expect((await datos(com)).map((d) => d.clave)).toEqual(['whatsapp_club']);
  });

  it('valida la clave y el largo', async () => {
    const com = await usuario(db, ['comision']);
    await expect(guardar(com, 'otra_cosa', 'x')).rejects.toThrow('Ese dato no existe.');
    await expect(guardar(com, 'contacto_seguro', 'a'.repeat(301))).rejects.toThrow('Escribí hasta 300 letras.');
    await guardar(com, 'contacto_seguro', 'a'.repeat(300));
  });

  it('el aviso de uso de datos admite hasta 20.000 letras y lo lee también quien no tiene cuenta', async () => {
    const com = await usuario(db, ['comision']);
    await guardar(com, 'aviso_datos', 'a'.repeat(20000));
    await expect(guardar(com, 'aviso_datos', 'a'.repeat(20001))).rejects.toThrow('Escribí hasta 20.000 letras.');
    await expect(guardar(com, 'whatsapp_club', 'a'.repeat(301))).rejects.toThrow('Escribí hasta 300 letras.');
    expect((await datos(null)).find((d) => d.clave === 'aviso_datos')?.valor).toHaveLength(20000);
    expect((await datos(null)).map((d) => d.clave)).toEqual(['aviso_datos', 'whatsapp_club']);
    await expect(db.query("insert into club_datos values ('whatsapp_club', repeat('a', 301)) on conflict (clave) do update set valor = excluded.valor")).rejects.toThrow(/check/);
    await guardar(com, 'aviso_datos', '');
    expect((await datos(null)).map((d) => d.clave)).not.toContain('aviso_datos');
  });

  it('la familia, el store, quien no tiene cuenta y la comisión sin dos pasos no guardan', async () => {
    const familia = await usuario(db);
    const store = await usuario(db, ['store']);
    const com = await usuario(db, ['comision']);
    await expect(guardar(familia, 'whatsapp_club', 'x')).rejects.toThrow(SIN_PERMISO);
    await expect(guardar(store, 'whatsapp_club', 'x', 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(guardar(com, 'whatsapp_club', 'x', 'aal1')).rejects.toThrow(SIN_PERMISO);
    await expect(como(db, null, "select guardar_dato_club('whatsapp_club', 'x')")).rejects.toThrow(/permission denied/);
    await expect(como(db, familia, 'select * from club_datos')).rejects.toThrow(/permission denied/);
    expect((await datos(familia)).find((d) => d.clave === 'whatsapp_club')?.valor).toBe('221 555-1111');
  });
});
