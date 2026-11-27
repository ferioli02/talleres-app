import type { PGlite } from '@electric-sql/pglite';

import { como as comoBase, crearUsuario, insertarChico as insertarChicoBase, nuevaBase } from './harness';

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

type Resumen = { nuevos: number; actualizados: number; errores: { fila: number; motivo: string }[] };

function usuario(roles: string[] = []) {
  return crearUsuario(db, { email: `p${++n}@test.com`, nombre: `Usuario ${n}`, roles });
}

// DNI único por llamada: 6 dígitos de prefijo propio + 2 dígitos
let dniN = 0;
function dni() {
  return String(60000000 + ++dniN);
}

function fila(extra: Record<string, unknown> = {}) {
  return { dni: dni(), nombre: 'Ana', apellido: 'Gómez', fecha_nacimiento: '2014-05-20', ...extra };
}

async function importar(usuarioId: string, filas: unknown, confirmar: boolean) {
  const rows = await como<{ r: Resumen }>(db, usuarioId, 'select importar_padron($1, $2) as r', [
    JSON.stringify(filas),
    confirmar,
  ]);
  return rows[0].r;
}

async function chicoPorDni(d: string) {
  const { rows } = await db.query<{
    id: string;
    nombre: string;
    apellido: string;
    fecha_nacimiento: Date;
    categoria_id: number | null;
    tipo_cuota_id: number | null;
    numero_socio: number;
    estado: string;
  }>('select *, descifrar(fecha_cifrada)::date as fecha_nacimiento from chicos where dni_huella = huella_dni($1)', [d]);
  return rows[0];
}

async function categoria(nombre = `Cat ${++n}`) {
  const { rows } = await db.query<{ id: number }>('insert into categorias (nombre) values ($1) returning id', [nombre]);
  return { id: rows[0].id, nombre };
}

async function tipo(activo = true) {
  const nombre = `Tipo ${++n}`;
  const { rows } = await db.query<{ id: number }>(
    'insert into tipos_cuota (nombre, monto, activo) values ($1, 1000, $2) returning id',
    [nombre, activo],
  );
  return { id: rows[0].id, nombre };
}

async function insertarChico(d: string, estado: string, socio?: number) {
  await insertarChicoBase(db, d, { nombre: 'Viejo', apellido: 'Nombre', fecha: '2010-01-01', estado, socio: socio ?? null });
}

async function actividad(actor: string) {
  const { rows } = await db.query<{ tipo: string; detalle: Record<string, unknown> }>(
    'select tipo, detalle from actividad where actor_id = $1 order by id',
    [actor],
  );
  return rows;
}

describe('importar_padron', () => {
  it('sin confirmar devuelve el resumen y no escribe nada', async () => {
    const com = await usuario(['comision']);
    const existente = dni();
    await insertarChico(existente, 'activo');
    const nueva = fila();
    const seq = () => db.query<{ last_value: string }>('select last_value from numero_socio_seq').then((x) => x.rows[0].last_value);
    const antesSeq = await seq();
    const r = await importar(com, [nueva, fila({ dni: existente, nombre: 'Cambiado' }), fila({ dni: '12' }), fila({ numero_socio: 99999 })], false);
    expect(r).toEqual({ nuevos: 2, actualizados: 1, errores: [{ fila: 3, motivo: 'DNI inválido (tiene que tener 7 u 8 números).' }] });
    expect(await seq()).toBe(antesSeq);
    expect(await chicoPorDni(nueva.dni)).toBeUndefined();
    expect((await chicoPorDni(existente)).nombre).toBe('Viejo');
    expect(await actividad(com)).toEqual([]);
  });

  it('confirmando inserta nuevos activos y actualiza existentes, y anota sin DNI', async () => {
    const com = await usuario(['comision']);
    const cat = await categoria();
    const t = await tipo();
    const pendiente = dni();
    const baja = dni();
    await insertarChico(pendiente, 'pendiente');
    await insertarChico(baja, 'baja');
    const nueva = fila({ nombre: '  Lola ', categoria: ` ${cat.nombre.toUpperCase()} `, tipo_cuota: t.nombre });
    const r = await importar(
      com,
      [
        nueva,
        fila({ dni: pendiente, nombre: 'Pedro', apellido: 'Ruiz', fecha_nacimiento: '2012-02-03' }),
        fila({ dni: baja, categoria: cat.nombre }),
        fila({ dni: '1' }),
      ],
      true,
    );
    expect(r).toEqual({ nuevos: 1, actualizados: 2, errores: [{ fila: 4, motivo: 'DNI inválido (tiene que tener 7 u 8 números).' }] });

    const c = await chicoPorDni(nueva.dni);
    expect(c).toMatchObject({ nombre: 'Lola', estado: 'activo', categoria_id: cat.id, tipo_cuota_id: t.id });
    const p = await chicoPorDni(pendiente);
    expect(p).toMatchObject({ nombre: 'Pedro', apellido: 'Ruiz', estado: 'activo' });
    expect(p.fecha_nacimiento.toISOString().slice(0, 10)).toBe('2012-02-03');
    expect(await chicoPorDni(baja)).toMatchObject({ estado: 'baja', categoria_id: cat.id });

    const act = await actividad(com);
    expect(act.filter((a) => a.tipo === 'padron_importado')).toEqual([
      { tipo: 'padron_importado', detalle: { nuevos: 1, actualizados: 2, errores: 1 } },
    ]);
    expect(act.filter((a) => a.tipo === 'chico_aprobado')).toHaveLength(1);
    expect(JSON.stringify(act)).not.toContain(nueva.dni);
  });

  it('categoría, tipo y número de socio ausentes conservan lo que ya tenía el chico', async () => {
    const com = await usuario(['comision']);
    const cat = await categoria();
    const t = await tipo();
    const d = dni();
    await importar(com, [fila({ dni: d, categoria: cat.nombre, tipo_cuota: t.nombre })], true);
    const antes = await chicoPorDni(d);
    await importar(com, [fila({ dni: d, nombre: 'Otro', categoria: '', tipo_cuota: null, numero_socio: null })], true);
    const despues = await chicoPorDni(d);
    expect(despues).toMatchObject({
      nombre: 'Otro',
      categoria_id: cat.id,
      tipo_cuota_id: t.id,
      numero_socio: antes.numero_socio,
    });
    const nuevo = fila();
    await importar(com, [nuevo], true);
    expect(await chicoPorDni(nuevo.dni)).toMatchObject({ categoria_id: null, tipo_cuota_id: null });
  });

  it('informa cada tipo de error con su número de fila y procesa las demás', async () => {
    const com = await usuario(['comision']);
    const inactivo = await tipo(false);
    const ocupado = dni();
    await insertarChico(ocupado, 'activo', 7001);
    const repetido = dni();
    const ok = fila();
    const filas = [
      fila({ dni: '123456' }),
      fila({ dni: repetido }),
      fila({ dni: repetido, nombre: 'Segundo' }),
      fila({ fecha_nacimiento: '2015-02-30' }),
      fila({ fecha_nacimiento: '20/05/2014' }),
      fila({ categoria: 'No existe esta' }),
      fila({ tipo_cuota: inactivo.nombre }),
      fila({ numero_socio: 7001 }),
      fila({ nombre: '  ' }),
      fila({ apellido: 'x'.repeat(81) }),
      ok,
    ];
    const r = await importar(com, filas, true);
    expect(r.nuevos).toBe(2);
    expect(r.errores).toEqual([
      { fila: 1, motivo: 'DNI inválido (tiene que tener 7 u 8 números).' },
      { fila: 3, motivo: 'DNI repetido en el archivo.' },
      { fila: 4, motivo: 'Fecha de nacimiento inválida (usá AAAA-MM-DD).' },
      { fila: 5, motivo: 'Fecha de nacimiento inválida (usá AAAA-MM-DD).' },
      { fila: 6, motivo: 'La categoría no existe.' },
      { fila: 7, motivo: 'El tipo de cuota no existe.' },
      { fila: 8, motivo: 'Ese número de socio ya lo tiene otro chico.' },
      { fila: 9, motivo: 'Falta el nombre o el apellido.' },
      { fila: 10, motivo: 'Falta el nombre o el apellido.' },
    ]);
    expect((await chicoPorDni(repetido)).nombre).toBe('Ana');
    expect(await chicoPorDni(ok.dni)).toBeDefined();
  });

  it('número de socio inválido tiene su propio motivo', async () => {
    const com = await usuario(['comision']);
    const malos = [0, -5, 1.5, 'abc', 3000000000, '12x'];
    const r = await importar(com, malos.map((m) => fila({ numero_socio: m })), true);
    expect(r.nuevos).toBe(0);
    expect(r.errores).toEqual(malos.map((_, i) => ({ fila: i + 1, motivo: 'Número de socio inválido.' })));
  });

  it('la fecha de nacimiento tiene que estar entre hace 100 años y hoy', async () => {
    const com = await usuario(['comision']);
    const f = (sql: string) => db.query<{ d: string }>(`select to_char(${sql}, 'YYYY-MM-DD') as d`).then((x) => x.rows[0].d);
    const mañana = await f("current_date + 1");
    const vieja = await f("current_date - interval '100 years' - interval '1 day'");
    const limite = await f("current_date - interval '100 years'");
    const hoy = await f('current_date');
    const adulto = await f("current_date - interval '40 years'");
    const r = await importar(
      com,
      [
        fila({ fecha_nacimiento: mañana }),
        fila({ fecha_nacimiento: vieja }),
        fila({ fecha_nacimiento: limite }),
        fila({ fecha_nacimiento: hoy }),
        fila({ fecha_nacimiento: adulto }),
      ],
      true,
    );
    expect(r.nuevos).toBe(3);
    expect(r.errores).toEqual([
      { fila: 1, motivo: 'Fecha de nacimiento inválida (usá AAAA-MM-DD).' },
      { fila: 2, motivo: 'Fecha de nacimiento inválida (usá AAAA-MM-DD).' },
    ]);
  });

  it('al pasar de pendiente a activo aprueba al responsable si sus datos coinciden con el padrón', async () => {
    const com = await usuario(['comision']);
    const adulto = await usuario();
    const d = dni();
    await como(db, adulto, 'select cargar_chico($1, $2, $3, $4)', [d, 'Nene', 'GOMEZ', '2014-05-20']);
    const { rows: antes } = await db.query<{ id: string; estado: string }>(
      'select c.id, v.estado from chicos c join vinculos v on v.chico_id = c.id and v.es_responsable where c.dni_huella = huella_dni($1)',
      [d],
    );
    expect(antes[0].estado).toBe('pendiente');
    const pend = () => como<{ chico_id: string }>(db, com, 'select chico_id from pendientes()');
    expect((await pend()).map((x) => x.chico_id)).toContain(antes[0].id);
    await importar(com, [fila({ dni: d })], true);
    const { rows } = await db.query<{ estado: string }>('select estado from vinculos where chico_id = $1', [antes[0].id]);
    expect(rows).toEqual([{ estado: 'aprobado' }]);
    expect((await pend()).map((x) => x.chico_id)).not.toContain(antes[0].id);
    expect(await actividad(com)).toContainEqual({ tipo: 'chico_aprobado', detalle: { chico_id: antes[0].id, origen: 'padron' } });
  });

  it('si los datos del responsable no coinciden con el padrón, sigue pendiente para la comisión', async () => {
    const com = await usuario(['comision']);
    const extrano = await usuario();
    const d = dni();
    await como(db, extrano, 'select cargar_chico($1, $2, $3, $4)', [d, 'Nene', 'Inventado', '2015-01-01']);
    await importar(com, [fila({ dni: d })], true);
    const c = await chicoPorDni(d);
    const { rows } = await db.query<{ estado: string; datos_coinciden: boolean | null }>(
      'select estado, datos_coinciden from vinculos where chico_id = $1',
      [c.id],
    );
    expect(rows).toEqual([{ estado: 'pendiente', datos_coinciden: false }]);
    const pend = await como<{ chico_id: string }>(db, com, 'select chico_id from pendientes()');
    expect(pend.map((x) => x.chico_id)).toContain(c.id);
    const visto = await como<{ nombre: string | null; numero_socio: number | null }>(
      db,
      extrano,
      'select nombre, numero_socio from mis_chicos() where chico_id = $1',
      [c.id],
    );
    expect(visto).toEqual([{ nombre: null, numero_socio: null }]);
    const familia = await usuario();
    await como(db, familia, 'select cargar_chico($1, $2, $3, $4)', [d, 'Ana', 'Gómez', '2014-05-20']);
    const { rows: resp } = await db.query<{ adulto_id: string }>(
      'select adulto_id from vinculos where chico_id = $1 and es_responsable',
      [c.id],
    );
    expect(resp).toEqual([{ adulto_id: familia }]);
  });

  it('un número de socio repetido dentro del archivo es error en la segunda fila', async () => {
    const com = await usuario(['comision']);
    const a = fila({ numero_socio: 7100 });
    const r = await importar(com, [a, fila({ numero_socio: 7100 })], true);
    expect(r.errores).toEqual([{ fila: 2, motivo: 'Ese número de socio ya lo tiene otro chico.' }]);
    expect((await chicoPorDni(a.dni)).numero_socio).toBe(7100);
  });

  it('el mismo chico puede conservar su propio número de socio', async () => {
    const com = await usuario(['comision']);
    const d = dni();
    await insertarChico(d, 'activo', 7200);
    const r = await importar(com, [fila({ dni: d, numero_socio: 7200 })], true);
    expect(r).toEqual({ nuevos: 0, actualizados: 1, errores: [] });
  });

  it('la secuencia avanza para no repetir un número de socio importado', async () => {
    const com = await usuario(['comision']);
    const grande = fila({ numero_socio: 9000 });
    await importar(com, [grande, fila(), fila()], true);
    const siguiente = fila();
    await importar(com, [siguiente], true);
    expect((await chicoPorDni(siguiente.dni)).numero_socio).toBeGreaterThan(9000);
  });

  it('nunca borra a un chico que no está en el archivo', async () => {
    const com = await usuario(['comision']);
    const ausente = dni();
    await insertarChico(ausente, 'activo');
    await importar(com, [fila()], true);
    expect(await chicoPorDni(ausente)).toBeDefined();
  });

  it('valida el formato y el tamaño del archivo', async () => {
    const com = await usuario(['comision']);
    for (const malo of [{ dni: '1' }, 'texto', null]) {
      await expect(importar(com, malo, true)).rejects.toThrow('El archivo no tiene el formato esperado.');
    }
    expect(await importar(com, [], true)).toEqual({ nuevos: 0, actualizados: 0, errores: [] });
    const muchas = Array.from({ length: 2001 }, () => ({}));
    await expect(importar(com, muchas, false)).rejects.toThrow('El archivo tiene más de 2000 filas. Dividilo en partes.');
  });

  it('falla para familia y store', async () => {
    for (const roles of [[], ['store']]) {
      const u = await usuario(roles);
      await expect(importar(u, [fila()], true)).rejects.toThrow(SIN_PERMISO);
    }
  });
  it('un DNI tapado (de un Excel exportado por la comisión) da un error que lo explica', async () => {
    const com = await usuario(['comision']);
    const r = await importar(com, [fila({ dni: '**.***.123' }), fila({ dni: '12*45678' }), fila()], false);
    const motivo = 'El DNI está tapado. Para importar, usá un Excel con los DNI completos.';
    expect(r.errores).toEqual([{ fila: 1, motivo }, { fila: 2, motivo }]);
    expect(r.nuevos).toBe(1);
  });
});

describe('exportar_padron', () => {
  it('lista todos los estados con categoría y tipo, ordenados por apellido y nombre', async () => {
    const com = await usuario(['admin']);
    const cat = await categoria();
    const t = await tipo();
    const apellido = `Zzexp${++n}`;
    const a = dni();
    const b = dni();
    const c = dni();
    await importar(
      com,
      [
        fila({ dni: a, apellido, nombre: 'Beto', categoria: cat.nombre, tipo_cuota: t.nombre }),
        fila({ dni: b, apellido, nombre: 'Aldo' }),
        fila({ dni: c, apellido: `Zzexq${n}` }),
      ],
      true,
    );
    await db.query("update chicos set estado = 'baja' where dni_huella = huella_dni($1)", [c]);
    const rows = await como<{ dni: string; apellido: string; nombre: string; categoria: string | null; tipo_cuota: string | null; estado: string }>(
      db,
      com,
      'select * from exportar_padron()',
    );
    const mios = rows.filter((x) => [a, b, c].includes(x.dni));
    expect(mios.map((x) => x.dni)).toEqual([b, a, c]);
    expect(mios[1]).toMatchObject({ categoria: cat.nombre, tipo_cuota: t.nombre, estado: 'activo' });
    expect(mios[0]).toMatchObject({ categoria: null, tipo_cuota: null });
    expect(mios[2].estado).toBe('baja');
    const orden = rows.map((x) => `${x.apellido}|${x.nombre}`);
    expect(orden).toEqual([...orden].sort((x, y) => x.localeCompare(y, 'en')));
  });

  it('la comisión recibe el DNI tapado; el admin, completo; las dos quedan anotadas', async () => {
    const d = dni();
    const com = await usuario(['comision']);
    const adm = await usuario(['admin']);
    await importar(com, [fila({ dni: d, apellido: `Zztapa${++n}` })], true);
    const tapados = await como<{ dni: string }>(db, com, 'select dni from exportar_padron()');
    expect(tapados.map((x) => x.dni)).toContain(`**.***.${d.slice(-3)}`);
    expect(tapados.map((x) => x.dni)).not.toContain(d);
    expect(tapados.every((x) => /^\*\*\.\*\*\*\.\d{3}$/.test(x.dni))).toBe(true);
    const completos = await como<{ dni: string }>(db, adm, 'select dni from exportar_padron()');
    expect(completos.map((x) => x.dni)).toContain(d);
    expect((await actividad(com)).at(-1)).toEqual({ tipo: 'padron_exportado', detalle: { dni_completo: false } });
    expect(await actividad(adm)).toEqual([{ tipo: 'padron_exportado', detalle: { dni_completo: true } }]);
  });

  it('el admin sin verificación en dos pasos no exporta', async () => {
    const adm = await usuario(['admin']);
    await expect(como(db, adm, 'select * from exportar_padron()', [], 'aal1')).rejects.toThrow(SIN_PERMISO);
  });

  it('falla para familia y store', async () => {
    for (const roles of [[], ['store']]) {
      const u = await usuario(roles);
      await expect(como(db, u, 'select * from exportar_padron()')).rejects.toThrow(SIN_PERMISO);
    }
  });
});

it('en una base nueva, el primer socio importado es el número 1', async () => {
  const limpia = await nuevaBase();
  try {
    const com = await crearUsuario(limpia, { email: 'primer@test.com', roles: ['comision'] });
    await comoBase(limpia, com, 'select importar_padron($1, true)', [JSON.stringify([fila(), fila()])], 'aal2');
    const { rows } = await limpia.query<{ n: number }>('select numero_socio as n from chicos order by n');
    expect(rows.map((r) => r.n)).toEqual([1, 2]);
  } finally {
    await limpia.close();
  }
});
