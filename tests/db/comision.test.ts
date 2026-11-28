import type { PGlite } from '@electric-sql/pglite';

import { como as comoBase, crearUsuario, insertarChico, nuevaBase } from './harness';

// Comisión y admin entran con la verificación en dos pasos; las pruebas que necesitan aal1 lo pasan explícito.
const como = <T>(db: PGlite, u: string | null, sql: string, params: unknown[] = [], aal = 'aal2') => comoBase<T>(db, u, sql, params, aal);

let db: PGlite;
let n = 0;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

const SIN_PERMISO = 'No tenés permiso para hacer esto.';

function usuario(roles: string[] = []) {
  return crearUsuario(db, { email: `c${++n}@test.com`, nombre: `Usuario ${n}`, roles });
}

async function nuevoChico(estado = 'pendiente') {
  return (await insertarChico(db, String(50000000 + ++n), { estado })).id;
}

async function vincular(adulto: string, chico: string, estado: string, esResponsable = false) {
  await db.query('insert into vinculos (adulto_id, chico_id, estado, es_responsable) values ($1, $2, $3, $4)', [
    adulto,
    chico,
    estado,
    esResponsable,
  ]);
}

async function categoria(nombre = `Cat ${++n}`) {
  const { rows } = await db.query<{ id: number }>('insert into categorias (nombre) values ($1) returning id', [nombre]);
  return rows[0].id;
}

async function tipo(activo = true, monto = 1000) {
  const { rows } = await db.query<{ id: number }>(
    'insert into tipos_cuota (nombre, monto, activo) values ($1, $2, $3) returning id',
    [`Tipo ${++n}`, monto, activo],
  );
  return rows[0].id;
}

async function actividad(actor: string) {
  const { rows } = await db.query<{ tipo: string; detalle: Record<string, unknown> }>(
    'select tipo, detalle from actividad where actor_id = $1 order by id',
    [actor],
  );
  return rows;
}

async function chico(id: string) {
  const { rows } = await db.query<{ estado: string; categoria_id: number | null; tipo_cuota_id: number | null }>(
    'select estado, categoria_id, tipo_cuota_id from chicos where id = $1',
    [id],
  );
  return rows[0];
}

async function vinculo(adulto: string, chicoId: string) {
  const { rows } = await db.query<{ estado: string; es_responsable: boolean }>(
    'select estado, es_responsable from vinculos where adulto_id = $1 and chico_id = $2',
    [adulto, chicoId],
  );
  return rows[0];
}

async function negadoAFamiliaYStore(sql: string, params: unknown[]) {
  for (const roles of [[], ['store']]) {
    const u = await usuario(roles);
    await expect(como(db, u, sql, params)).rejects.toThrow(SIN_PERMISO);
  }
}

describe('aprobar_chico', () => {
  it('pasa a activo con categoría y tipo, aprueba al responsable y anota', async () => {
    const com = await usuario(['comision']);
    const adulto = await usuario();
    const c = await nuevoChico();
    await vincular(adulto, c, 'pendiente', true);
    const cat = await categoria();
    const t = await tipo();
    await como(db, com, 'select aprobar_chico($1, $2, $3)', [c, cat, t]);
    expect(await chico(c)).toEqual({ estado: 'activo', categoria_id: cat, tipo_cuota_id: t });
    expect(await vinculo(adulto, c)).toEqual({ estado: 'aprobado', es_responsable: true });
    expect(await actividad(com)).toEqual([
      { tipo: 'chico_aprobado', detalle: { chico_id: c, categoria_id: cat, tipo_cuota_id: t } },
    ]);
  });

  it('un admin también puede, pero solo con la verificación en dos pasos', async () => {
    const admin = await usuario(['admin']);
    const c = await nuevoChico();
    const cat = await categoria();
    const t = await tipo();
    await expect(como(db, admin, 'select aprobar_chico($1, $2, $3)', [c, cat, t], 'aal1')).rejects.toThrow('No tenés permiso para hacer esto.');
    expect((await chico(c)).estado).toBe('pendiente');
    await como(db, admin, 'select aprobar_chico($1, $2, $3)', [c, cat, t], 'aal2');
    expect((await chico(c)).estado).toBe('activo');
  });

  it('admin y comisión con aal1 no leen el padrón y con aal2 sí', async () => {
    const admin = await usuario(['admin']);
    const com = await usuario(['comision']);
    await nuevoChico();
    const leer = (u: string, aal: string) => como<{ n: number }>(db, u, 'select count(*)::int as n from chicos', [], aal);
    expect((await leer(admin, 'aal1'))[0].n).toBe(0);
    expect((await leer(admin, 'aal2'))[0].n).toBeGreaterThan(0);
    expect((await leer(com, 'aal1'))[0].n).toBe(0);
    expect((await leer(com, 'aal2'))[0].n).toBeGreaterThan(0);
    await expect(como(db, com, 'select * from pendientes()', [], 'aal1')).rejects.toThrow('No tenés permiso para hacer esto.');
  });

  it('falla para familia y store', async () => {
    const c = await nuevoChico();
    await negadoAFamiliaYStore('select aprobar_chico($1, $2, $3)', [c, await categoria(), await tipo()]);
    expect((await chico(c)).estado).toBe('pendiente');
  });

  it('falla si el chico ya está activo, de baja o no existe', async () => {
    const com = await usuario(['comision']);
    const cat = await categoria();
    const t = await tipo();
    const msg = 'Ese chico no está pendiente de aprobación.';
    for (const id of [await nuevoChico('activo'), await nuevoChico('baja'), '00000000-0000-0000-0000-000000000000']) {
      await expect(como(db, com, 'select aprobar_chico($1, $2, $3)', [id, cat, t])).rejects.toThrow(msg);
    }
  });

  it('falla si la categoría no existe o el tipo no existe o está inactivo', async () => {
    const com = await usuario(['comision']);
    const c = await nuevoChico();
    const cat = await categoria();
    await expect(como(db, com, 'select aprobar_chico($1, $2, $3)', [c, 32000, await tipo()])).rejects.toThrow(
      'Esa categoría no existe.',
    );
    const msg = 'Ese tipo de cuota no existe o no está activo.';
    await expect(como(db, com, 'select aprobar_chico($1, $2, $3)', [c, cat, await tipo(false)])).rejects.toThrow(msg);
    await expect(como(db, com, 'select aprobar_chico($1, $2, $3)', [c, cat, 999999])).rejects.toThrow(msg);
    expect((await chico(c)).estado).toBe('pendiente');
  });
});

describe('aprobar_vinculo', () => {
  it('pasa de pendiente a aprobado sin tocar el responsable y anota', async () => {
    const com = await usuario(['comision']);
    const resp = await usuario();
    const adulto = await usuario();
    const c = await nuevoChico('activo');
    await vincular(resp, c, 'aprobado', true);
    await vincular(adulto, c, 'pendiente');
    await como(db, com, 'select aprobar_vinculo($1, $2)', [adulto, c]);
    expect(await vinculo(adulto, c)).toEqual({ estado: 'aprobado', es_responsable: false });
    expect(await actividad(com)).toEqual([{ tipo: 'adulto_aprobado', detalle: { adulto_id: adulto, chico_id: c } }]);
  });

  it('falla para familia y store', async () => {
    const adulto = await usuario();
    const c = await nuevoChico('activo');
    await vincular(adulto, c, 'pendiente');
    await negadoAFamiliaYStore('select aprobar_vinculo($1, $2)', [adulto, c]);
    expect((await vinculo(adulto, c)).estado).toBe('pendiente');
  });

  it('no aprueba adultos de chicos pendientes ni de baja', async () => {
    const com = await usuario(['comision']);
    const adulto = await usuario();
    const resp = await usuario();
    const pendiente = await nuevoChico('pendiente');
    await vincular(adulto, pendiente, 'pendiente');
    await expect(como(db, com, 'select aprobar_vinculo($1, $2)', [adulto, pendiente])).rejects.toThrow(
      'Primero hay que aprobar al chico.',
    );
    const baja = await nuevoChico('baja');
    await vincular(adulto, baja, 'pendiente');
    await expect(como(db, com, 'select aprobar_vinculo($1, $2)', [adulto, baja])).rejects.toThrow(
      'Ese chico está dado de baja.',
    );
    // Un responsable pendiente de un chico pendiente: aplica el primer mensaje.
    await vincular(resp, pendiente, 'pendiente', true);
    await expect(como(db, com, 'select aprobar_vinculo($1, $2)', [resp, pendiente])).rejects.toThrow(
      'Primero hay que aprobar al chico.',
    );
    for (const [a, c] of [[adulto, pendiente], [adulto, baja], [resp, pendiente]]) {
      expect((await vinculo(a, c)).estado).toBe('pendiente');
    }
  });

  it('falla si el vínculo ya está aprobado o no existe', async () => {
    const com = await usuario(['comision']);
    const adulto = await usuario();
    const c = await nuevoChico('activo');
    await vincular(adulto, c, 'aprobado');
    const msg = 'Ese adulto no está pendiente de aprobación.';
    await expect(como(db, com, 'select aprobar_vinculo($1, $2)', [adulto, c])).rejects.toThrow(msg);
    await expect(como(db, com, 'select aprobar_vinculo($1, $2)', [com, c])).rejects.toThrow(msg);
  });
});

describe('rechazar_vinculo', () => {
  it('borra un vínculo pendiente y anota los ids', async () => {
    const com = await usuario(['comision']);
    const adulto = await usuario();
    const c = await nuevoChico('activo');
    await vincular(adulto, c, 'pendiente');
    await como(db, com, 'select rechazar_vinculo($1, $2)', [adulto, c]);
    expect(await vinculo(adulto, c)).toBeUndefined();
    expect((await actividad(com)).at(-1)).toEqual({
      tipo: 'adulto_rechazado',
      detalle: { adulto_id: adulto, chico_id: c },
    });
  });

  it('falla para familia y store', async () => {
    const adulto = await usuario();
    const c = await nuevoChico('activo');
    await vincular(adulto, c, 'pendiente');
    await negadoAFamiliaYStore('select rechazar_vinculo($1, $2)', [adulto, c]);
    expect((await vinculo(adulto, c)).estado).toBe('pendiente');
  });

  it('no rechaza un vínculo aprobado ni uno que no existe', async () => {
    const com = await usuario(['comision']);
    const adulto = await usuario();
    const c = await nuevoChico('activo');
    await vincular(adulto, c, 'aprobado');
    const msg = 'Ese adulto no está pendiente de aprobación.';
    await expect(como(db, com, 'select rechazar_vinculo($1, $2)', [adulto, c])).rejects.toThrow(msg);
    await expect(como(db, com, 'select rechazar_vinculo($1, $2)', [com, c])).rejects.toThrow(msg);
    expect((await vinculo(adulto, c)).estado).toBe('aprobado');
  });
});

describe('cambiar_responsable', () => {
  it('deja al nuevo adulto como único responsable y anota anterior y nuevo', async () => {
    const com = await usuario(['comision']);
    const viejo = await usuario();
    const nuevo = await usuario();
    const c = await nuevoChico('activo');
    await vincular(viejo, c, 'aprobado', true);
    await vincular(nuevo, c, 'aprobado');
    await como(db, com, 'select cambiar_responsable($1, $2)', [c, nuevo]);
    expect(await vinculo(viejo, c)).toEqual({ estado: 'aprobado', es_responsable: false });
    expect(await vinculo(nuevo, c)).toEqual({ estado: 'aprobado', es_responsable: true });
    expect(await actividad(com)).toEqual([
      { tipo: 'responsable_cambiado', detalle: { chico_id: c, anterior: viejo, nuevo } },
    ]);
  });

  it('funciona si el chico no tenía responsable', async () => {
    const com = await usuario(['comision']);
    const nuevo = await usuario();
    const c = await nuevoChico('activo');
    await vincular(nuevo, c, 'aprobado');
    await como(db, com, 'select cambiar_responsable($1, $2)', [c, nuevo]);
    expect((await vinculo(nuevo, c)).es_responsable).toBe(true);
    expect((await actividad(com))[0].detalle).toEqual({ chico_id: c, anterior: null, nuevo });
  });

  it('falla para familia y store', async () => {
    const nuevo = await usuario();
    const c = await nuevoChico('activo');
    await vincular(nuevo, c, 'aprobado');
    await negadoAFamiliaYStore('select cambiar_responsable($1, $2)', [c, nuevo]);
  });

  it('falla si el adulto no tiene vínculo aprobado y no cambia nada', async () => {
    const com = await usuario(['comision']);
    const viejo = await usuario();
    const pendiente = await usuario();
    const ajeno = await usuario();
    const c = await nuevoChico('activo');
    await vincular(viejo, c, 'aprobado', true);
    await vincular(pendiente, c, 'pendiente');
    const msg = 'Esa persona tiene que estar aprobada como adulto del chico.';
    await expect(como(db, com, 'select cambiar_responsable($1, $2)', [c, pendiente])).rejects.toThrow(msg);
    await expect(como(db, com, 'select cambiar_responsable($1, $2)', [c, ajeno])).rejects.toThrow(msg);
    expect(await vinculo(viejo, c)).toEqual({ estado: 'aprobado', es_responsable: true });
  });

  it('falla si la persona está bloqueada o el chico está de baja', async () => {
    const com = await usuario(['comision']);
    const bloqueado = await usuario();
    const c = await nuevoChico('activo');
    await vincular(bloqueado, c, 'aprobado');
    await db.query('update perfiles set bloqueado = true where id = $1', [bloqueado]);
    await expect(como(db, com, 'select cambiar_responsable($1, $2)', [c, bloqueado])).rejects.toThrow(
      'Esa persona tiene la cuenta bloqueada.',
    );
    const adulto = await usuario();
    const baja = await nuevoChico('baja');
    await vincular(adulto, baja, 'aprobado');
    await expect(como(db, com, 'select cambiar_responsable($1, $2)', [baja, adulto])).rejects.toThrow(
      'Ese chico está dado de baja.',
    );
    expect((await vinculo(bloqueado, c)).es_responsable).toBe(false);
  });
});

describe('dar_de_baja', () => {
  it('pone el chico en baja y anota', async () => {
    const com = await usuario(['comision']);
    const c = await nuevoChico('activo');
    await como(db, com, 'select dar_de_baja($1)', [c]);
    expect((await chico(c)).estado).toBe('baja');
    expect(await actividad(com)).toEqual([{ tipo: 'chico_baja', detalle: { chico_id: c } }]);
  });

  it('falla para familia y store', async () => {
    const c = await nuevoChico('activo');
    await negadoAFamiliaYStore('select dar_de_baja($1)', [c]);
    expect((await chico(c)).estado).toBe('activo');
  });

  it('falla si ya está de baja', async () => {
    const com = await usuario(['comision']);
    const c = await nuevoChico('baja');
    await expect(como(db, com, 'select dar_de_baja($1)', [c])).rejects.toThrow('Ese chico ya está dado de baja.');
  });

  it('falla si el chico no existe y no anota nada', async () => {
    const com = await usuario(['comision']);
    await expect(
      como(db, com, 'select dar_de_baja($1)', ['00000000-0000-0000-0000-000000000000']),
    ).rejects.toThrow('Ese chico no existe.');
    expect(await actividad(com)).toEqual([]);
  });
});

describe('guardar_tipo_cuota', () => {
  it('crea, devuelve el id y anota', async () => {
    const com = await usuario(['comision']);
    const [{ id }] = await como<{ id: number }>(
      db,
      com,
      `select guardar_tipo_cuota(null, '  Familiar ${++n} ', 2500.5, true) as id`,
    );
    const { rows } = await db.query<{ nombre: string; monto: string; activo: boolean }>(
      'select nombre, monto, activo from tipos_cuota where id = $1',
      [id],
    );
    expect(rows[0].nombre).toBe(`Familiar ${n}`);
    expect(Number(rows[0].monto)).toBe(2500.5);
    expect(rows[0].activo).toBe(true);
    const [a] = await actividad(com);
    expect(a.tipo).toBe('tipo_cuota_guardado');
    expect(a.detalle).toMatchObject({ tipo_cuota_id: id, monto_anterior: null, monto_nuevo: 2500.5 });
  });

  it('edita y anota monto anterior y nuevo', async () => {
    const com = await usuario(['comision']);
    const t = await tipo(true, 1000);
    const [{ id }] = await como<{ id: number }>(db, com, `select guardar_tipo_cuota($1, 'Renombrado ${++n}', 1500, false) as id`, [t]);
    expect(id).toBe(t);
    const { rows } = await db.query<{ monto: string; activo: boolean }>('select monto, activo from tipos_cuota where id = $1', [t]);
    expect(Number(rows[0].monto)).toBe(1500);
    expect(rows[0].activo).toBe(false);
    const [a] = await actividad(com);
    expect(a.detalle).toMatchObject({ tipo_cuota_id: t, monto_anterior: 1000, monto_nuevo: 1500 });
  });

  it('falla para familia y store', async () => {
    await negadoAFamiliaYStore(`select guardar_tipo_cuota(null, 'Nada', 1, true)`, []);
  });

  it('valida nombre y monto', async () => {
    const com = await usuario(['comision']);
    for (const nombre of ['', '   ', 'a'.repeat(81)]) {
      await expect(como(db, com, 'select guardar_tipo_cuota(null, $1, 1, true)', [nombre])).rejects.toThrow('Revisá el nombre.');
    }
    await expect(como(db, com, `select guardar_tipo_cuota(null, 'Negativo', -1, true)`)).rejects.toThrow(
      'El monto no puede ser negativo.',
    );
    await expect(como(db, com, `select guardar_tipo_cuota(999999, 'Fantasma', 1, true)`)).rejects.toThrow(
      'Ese tipo de cuota no existe.',
    );
    await expect(como(db, com, `select guardar_tipo_cuota(null, 'Sin activo', 1, null)`)).rejects.toThrow(
      'Indicá si el tipo de cuota está activo.',
    );
    for (const monto of ['10.005', '10000000000']) {
      await expect(como(db, com, `select guardar_tipo_cuota(null, 'Monto', ${monto}, true)`)).rejects.toThrow(
        'Revisá el monto: hasta 2 decimales.',
      );
    }
    await como(db, com, `select guardar_tipo_cuota(null, 'Tope ${++n}', 9999999999.99, true)`);
  });

  it('falla con nombre repetido', async () => {
    const com = await usuario(['comision']);
    const nombre = `Repetido ${++n}`;
    await como(db, com, 'select guardar_tipo_cuota(null, $1, 1, true)', [nombre]);
    await expect(como(db, com, 'select guardar_tipo_cuota(null, $1, 1, true)', [nombre])).rejects.toThrow(
      'Ya hay un tipo de cuota con ese nombre.',
    );
  });
});

describe('asignar_tipo_cuota', () => {
  it('asigna un tipo activo y anota', async () => {
    const com = await usuario(['comision']);
    const c = await nuevoChico('activo');
    const t = await tipo();
    await como(db, com, 'select asignar_tipo_cuota($1, $2)', [c, t]);
    expect((await chico(c)).tipo_cuota_id).toBe(t);
    expect(await actividad(com)).toEqual([{ tipo: 'tipo_cuota_asignado', detalle: { chico_id: c, tipo_cuota_id: t } }]);
  });

  it('falla para familia y store', async () => {
    await negadoAFamiliaYStore('select asignar_tipo_cuota($1, $2)', [await nuevoChico('activo'), await tipo()]);
  });

  it('permite chicos pendientes pero no chicos de baja', async () => {
    const com = await usuario(['comision']);
    const t = await tipo();
    const pendiente = await nuevoChico('pendiente');
    await como(db, com, 'select asignar_tipo_cuota($1, $2)', [pendiente, t]);
    expect((await chico(pendiente)).tipo_cuota_id).toBe(t);
    const baja = await nuevoChico('baja');
    await expect(como(db, com, 'select asignar_tipo_cuota($1, $2)', [baja, t])).rejects.toThrow(
      'Ese chico está dado de baja.',
    );
    expect((await chico(baja)).tipo_cuota_id).toBeNull();
  });

  it('falla con tipo inactivo o inexistente', async () => {
    const com = await usuario(['comision']);
    const c = await nuevoChico('activo');
    const msg = 'Ese tipo de cuota no existe o no está activo.';
    await expect(como(db, com, 'select asignar_tipo_cuota($1, $2)', [c, await tipo(false)])).rejects.toThrow(msg);
    await expect(como(db, com, 'select asignar_tipo_cuota($1, $2)', [c, 999999])).rejects.toThrow(msg);
  });
});

describe('guardar_categoria', () => {
  it('crea y devuelve el id, y anota', async () => {
    const com = await usuario(['comision']);
    const [{ id }] = await como<{ id: number }>(db, com, `select guardar_categoria(' Sub-${++n} ') as id`);
    const { rows } = await db.query<{ nombre: string }>('select nombre from categorias where id = $1', [id]);
    expect(rows[0].nombre).toBe(`Sub-${n}`);
    expect(await actividad(com)).toEqual([{ tipo: 'categoria_guardada', detalle: { categoria_id: id } }]);
  });

  it('falla para familia y store', async () => {
    await negadoAFamiliaYStore(`select guardar_categoria('Nada')`, []);
  });

  it('valida el nombre', async () => {
    const com = await usuario(['comision']);
    for (const nombre of ['', '  ', 'a'.repeat(81)]) {
      await expect(como(db, com, 'select guardar_categoria($1)', [nombre])).rejects.toThrow('Revisá el nombre.');
    }
    const repetido = `Repetida ${++n}`;
    await como(db, com, 'select guardar_categoria($1)', [repetido]);
    await expect(como(db, com, 'select guardar_categoria($1)', [repetido])).rejects.toThrow(
      'Ya hay una categoría con ese nombre.',
    );
  });
});

describe('pendientes', () => {
  type Fila = { tipo: string; chico_id: string; chico: string; adulto_id: string; adulto: string };

  it('lista chicos pendientes y adultos pendientes de chicos activos, más viejos primero', async () => {
    const com = await usuario(['comision']);
    const resp = await usuario();
    const otro = await usuario();
    const chicoPend = await nuevoChico('pendiente');
    await vincular(resp, chicoPend, 'pendiente', true);
    const chicoAct = await nuevoChico('activo');
    await vincular(otro, chicoAct, 'pendiente');
    // Pendiente de un chico que sigue pendiente: no es fila de 'adulto'.
    const segundo = await usuario();
    await vincular(segundo, chicoPend, 'pendiente');
    await db.query(`update vinculos set creado_en = now() - interval '2 days' where chico_id = $1 and adulto_id = $2`, [chicoPend, resp]);
    await db.query(`update chicos set creado_en = now() - interval '3 days' where id = $1`, [chicoPend]);
    await db.query(`update vinculos set creado_en = now() - interval '1 day' where chico_id = $1 and adulto_id = $2`, [chicoAct, otro]);
    const mias = (await como<Fila>(db, com, 'select * from pendientes()')).filter((f) =>
      [chicoPend, chicoAct].includes(f.chico_id),
    );
    expect(mias.map((f) => [f.tipo, f.chico_id, f.adulto_id])).toEqual([
      ['chico', chicoPend, resp],
      ['adulto', chicoAct, otro],
    ]);
    expect(mias[0].chico).toBe('Juan Pérez');
    expect(mias[1].adulto).toMatch(/^Usuario \d+$/);
  });

  it('falla para familia y store', async () => {
    await negadoAFamiliaYStore('select * from pendientes()', []);
  });
});

it('anon no puede ejecutar las funciones de comisión', async () => {
  await expect(como(db, null, 'select * from pendientes()')).rejects.toThrow(/permission denied/);
  await expect(como(db, null, `select guardar_categoria('x')`)).rejects.toThrow(/permission denied/);
});
