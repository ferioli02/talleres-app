import type { PGlite } from '@electric-sql/pglite';

import { como, crearUsuario, nuevaBase } from './harness';

let db: PGlite;
let n = 0;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

const DOS_PASOS = 'Para hacer esto tenés que entrar con la verificación en dos pasos.';
const SIN_PERMISO = 'No tenés permiso para hacer esto.';
const SIN_CUENTA = 'Esa persona no tiene cuenta en la app.';
const INEXISTENTE = '00000000-0000-0000-0000-000000000000';

// Las acciones de administración exigen la verificación en dos pasos (aal2).
function comoAdmin<T>(actor: string, sql: string, params: unknown[] = []) {
  return como<T>(db, actor, sql, params, 'aal2');
}

function usuario(roles: string[] = [], email = `a${++n}@test.com`) {
  return crearUsuario(db, { email, nombre: `Usuario ${n}`, roles });
}

async function actividad(actor: string) {
  const { rows } = await db.query<{
    tipo: string;
    detalle: Record<string, unknown>;
  }>('select tipo, detalle from actividad where actor_id = $1 order by id', [actor]);
  return rows;
}

async function roles(id: string) {
  const { rows } = await db.query<{ rol: string }>('select rol from roles where usuario_id = $1 order by rol', [id]);
  return rows.map((r) => r.rol);
}

async function bloqueado(id: string) {
  const { rows } = await db.query<{ bloqueado: boolean }>('select bloqueado from perfiles where id = $1', [id]);
  return rows[0].bloqueado;
}

async function negadoAFamiliaStoreYComision(sql: string, params: unknown[]) {
  for (const r of [[], ['store'], ['comision']]) {
    const u = await usuario(r);
    await expect(como(db, u, sql, params)).rejects.toThrow(SIN_PERMISO);
  }
}

describe('buscar_usuario', () => {
  it('encuentra por email sin distinguir mayúsculas y devuelve roles y bloqueo', async () => {
    const admin = await usuario(['admin']);
    const email = `Busca${++n}@Test.com`;
    const u = await usuario(['store', 'profe'], email);
    const filas = await comoAdmin<{
      usuario_id: string;
      nombre: string;
      roles: string[];
      bloqueado: boolean;
    }>(admin, 'select usuario_id, nombre, roles::text[] as roles, bloqueado from buscar_usuario($1)', [
      email.toUpperCase(),
    ]);
    expect(filas).toEqual([
      {
        usuario_id: u,
        nombre: `Usuario ${n}`,
        roles: ['store', 'profe'],
        bloqueado: false,
      },
    ]);
  });

  it('devuelve el bloqueo y una lista vacía si no tiene roles', async () => {
    const admin = await usuario(['admin']);
    const email = `sinroles${++n}@test.com`;
    const u = await usuario([], email);
    await db.query('update perfiles set bloqueado = true where id = $1', [u]);
    const [fila] = await comoAdmin<{ roles: string[]; bloqueado: boolean }>(
      admin,
      'select roles::text[] as roles, bloqueado from buscar_usuario($1)',
      [email],
    );
    expect(fila).toMatchObject({ roles: [], bloqueado: true });
  });

  it('no devuelve filas si no hay coincidencia exacta', async () => {
    const admin = await usuario(['admin']);
    const email = `exacto${++n}@test.com`;
    await usuario([], email);
    expect(await comoAdmin(admin, 'select * from buscar_usuario($1)', [email.slice(1)])).toEqual([]);
    expect(await comoAdmin(admin, 'select * from buscar_usuario($1)', ['%@test.com'])).toEqual([]);
  });

  it('falla para familia, store y comisión', async () => {
    await negadoAFamiliaStoreYComision('select * from buscar_usuario($1)', ['x@test.com']);
  });
});

describe('asignar_rol', () => {
  it('asigna el rol y anota', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario();
    await comoAdmin(admin, `select asignar_rol($1, 'store')`, [u]);
    expect(await roles(u)).toEqual(['store']);
    expect(await actividad(admin)).toEqual([{ tipo: 'rol_asignado', detalle: { usuario_id: u, rol: 'store' } }]);
  });

  it('es idempotente: repetirlo no cambia nada ni anota de nuevo', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario(['comision']);
    await comoAdmin(admin, `select asignar_rol($1, 'comision')`, [u]);
    expect(await roles(u)).toEqual(['comision']);
    expect(await actividad(admin)).toEqual([]);
  });

  it('falla para familia, store y comisión', async () => {
    const u = await usuario();
    await negadoAFamiliaStoreYComision(`select asignar_rol($1, 'admin')`, [u]);
    expect(await roles(u)).toEqual([]);
  });

  it('falla si la persona no tiene cuenta o no se indica el rol', async () => {
    const admin = await usuario(['admin']);
    await expect(comoAdmin(admin, `select asignar_rol($1, 'store')`, [INEXISTENTE])).rejects.toThrow(SIN_CUENTA);
    const u = await usuario();
    await expect(comoAdmin(admin, 'select asignar_rol($1, null)', [u])).rejects.toThrow('Indicá el rol.');
  });
});

describe('quitar_rol', () => {
  it('quita el rol y anota', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario(['store', 'profe']);
    await comoAdmin(admin, `select quitar_rol($1, 'store')`, [u]);
    expect(await roles(u)).toEqual(['profe']);
    expect(await actividad(admin)).toEqual([{ tipo: 'rol_quitado', detalle: { usuario_id: u, rol: 'store' } }]);
  });

  it('si no tenía el rol no falla ni anota', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario();
    await comoAdmin(admin, `select quitar_rol($1, 'store')`, [u]);
    expect(await actividad(admin)).toEqual([]);
  });

  it('un admin puede quitarle admin a otro, pero no a sí mismo', async () => {
    const admin = await usuario(['admin']);
    const otro = await usuario(['admin']);
    await comoAdmin(admin, `select quitar_rol($1, 'admin')`, [otro]);
    expect(await roles(otro)).toEqual([]);
    await expect(comoAdmin(admin, `select quitar_rol($1, 'admin')`, [admin])).rejects.toThrow(
      'No podés quitarte el rol de administrador.',
    );
    expect(await roles(admin)).toEqual(['admin']);
  });

  it('quitar o bloquear a otro admin funciona mientras quede uno sin bloquear', async () => {
    const admin = await usuario(['admin']);
    const b = await usuario(['admin']);
    const c = await usuario(['admin']);
    await comoAdmin(admin, 'select bloquear_usuario($1, true)', [b]);
    await comoAdmin(admin, `select quitar_rol($1, 'admin')`, [c]);
    expect(await bloqueado(b)).toBe(true);
    expect(await roles(c)).toEqual([]);
  });

  it('puede quitarse a sí mismo otro rol', async () => {
    const admin = await usuario(['admin', 'store']);
    await comoAdmin(admin, `select quitar_rol($1, 'store')`, [admin]);
    expect(await roles(admin)).toEqual(['admin']);
  });

  it('falla para familia, store y comisión', async () => {
    const u = await usuario(['store']);
    await negadoAFamiliaStoreYComision(`select quitar_rol($1, 'store')`, [u]);
    expect(await roles(u)).toEqual(['store']);
  });

  it('falla si la persona no tiene cuenta o no se indica el rol', async () => {
    const admin = await usuario(['admin']);
    await expect(comoAdmin(admin, `select quitar_rol($1, 'store')`, [INEXISTENTE])).rejects.toThrow(SIN_CUENTA);
    const u = await usuario(['store']);
    await expect(comoAdmin(admin, 'select quitar_rol($1, null)', [u])).rejects.toThrow('Indicá el rol.');
    expect(await roles(u)).toEqual(['store']);
  });
});

describe('bloquear_usuario', () => {
  it('bloquea y desbloquea, y anota cada cambio', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario();
    await comoAdmin(admin, 'select bloquear_usuario($1, true)', [u]);
    expect(await bloqueado(u)).toBe(true);
    await comoAdmin(admin, 'select bloquear_usuario($1, false)', [u]);
    expect(await bloqueado(u)).toBe(false);
    expect(await actividad(admin)).toEqual([
      { tipo: 'usuario_bloqueado', detalle: { usuario_id: u } },
      { tipo: 'usuario_desbloqueado', detalle: { usuario_id: u } },
    ]);
  });

  it('si ya estaba en ese estado no anota', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario();
    await comoAdmin(admin, 'select bloquear_usuario($1, false)', [u]);
    expect(await actividad(admin)).toEqual([]);
  });

  it('no se puede bloquear la propia cuenta', async () => {
    const admin = await usuario(['admin']);
    await expect(comoAdmin(admin, 'select bloquear_usuario($1, true)', [admin])).rejects.toThrow(
      'No podés bloquear tu propia cuenta.',
    );
    expect(await bloqueado(admin)).toBe(false);
  });

  it('el bloqueado pierde es_comision() y no puede usar funciones de comisión', async () => {
    const admin = await usuario(['admin']);
    const com = await usuario(['comision']);
    expect((await comoAdmin<{ ok: boolean }>(com, 'select es_comision() as ok'))[0].ok).toBe(true);
    await comoAdmin(admin, 'select bloquear_usuario($1, true)', [com]);
    expect((await comoAdmin<{ ok: boolean }>(com, 'select es_comision() as ok'))[0].ok).toBe(false);
    await expect(comoAdmin(com, 'select * from pendientes()')).rejects.toThrow(SIN_PERMISO);
    await comoAdmin(admin, 'select bloquear_usuario($1, false)', [com]);
    expect((await comoAdmin<{ ok: boolean }>(com, 'select es_comision() as ok'))[0].ok).toBe(true);
  });

  it('falla para familia, store y comisión', async () => {
    const u = await usuario();
    await negadoAFamiliaStoreYComision('select bloquear_usuario($1, true)', [u]);
    expect(await bloqueado(u)).toBe(false);
  });

  it('falla si la persona no tiene cuenta o no se indica el estado', async () => {
    const admin = await usuario(['admin']);
    await expect(comoAdmin(admin, 'select bloquear_usuario($1, true)', [INEXISTENTE])).rejects.toThrow(SIN_CUENTA);
    const u = await usuario();
    await expect(comoAdmin(admin, 'select bloquear_usuario($1, null)', [u])).rejects.toThrow(
      'Indicá si hay que bloquear o desbloquear la cuenta.',
    );
  });
});

describe('verificación en dos pasos y cuentas bloqueadas', () => {
  const llamadas = [
    ['select * from buscar_usuario($1)', 'x@test.com'],
    [`select asignar_rol($1, 'store')`, null],
    [`select quitar_rol($1, 'store')`, null],
    ['select bloquear_usuario($1, true)', null],
  ];

  it('un admin sin dos pasos (aal1) es rechazado en todas las funciones y no cambia nada', async () => {
    const admin = await usuario(['admin']);
    const u = await usuario(['store']);
    for (const [sql, param] of llamadas) {
      await expect(como(db, admin, sql as string, [param ?? u])).rejects.toThrow(DOS_PASOS);
    }
    expect(await roles(u)).toEqual(['store']);
    expect(await bloqueado(u)).toBe(false);
    expect(await actividad(admin)).toEqual([]);
  });

  it('quien no es admin sigue recibiendo "sin permiso", tenga o no dos pasos', async () => {
    const com = await usuario(['comision']);
    for (const [sql, param] of llamadas) {
      await expect(comoAdmin(com, sql as string, [param ?? com])).rejects.toThrow(SIN_PERMISO);
    }
  });

  it('un admin bloqueado (con dos pasos) es rechazado', async () => {
    const admin = await usuario(['admin']);
    const otro = await usuario(['admin']);
    const u = await usuario();
    await comoAdmin(otro, 'select bloquear_usuario($1, true)', [admin]);
    await expect(comoAdmin(admin, `select asignar_rol($1, 'store')`, [u])).rejects.toThrow(SIN_PERMISO);
    expect(await roles(u)).toEqual([]);
  });
});

it('anon no puede ejecutar las funciones de admin', async () => {
  await expect(como(db, null, `select * from buscar_usuario('x@test.com')`)).rejects.toThrow(/permission denied/);
  await expect(como(db, null, 'select bloquear_usuario($1, true)', [INEXISTENTE])).rejects.toThrow(/permission denied/);
});
