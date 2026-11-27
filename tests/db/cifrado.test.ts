import type { PGlite } from '@electric-sql/pglite';

import { aplicarMigraciones, como, crearUsuario, insertarChico, nuevaBase } from './harness';

const SIN_PERMISO = 'No tenés permiso para hacer esto.';
const CIFRADO = '20261127000015';

let db: PGlite;
let n = 0;

beforeAll(async () => {
  db = await nuevaBase();
});

afterAll(async () => {
  await db.close();
});

function usuario(roles: string[] = []) {
  return crearUsuario(db, { email: `cif${++n}@test.com`, nombre: `Usuario ${n}`, roles });
}

it('leyendo la tabla como superusuario no aparece ningún DNI ni fecha en claro', async () => {
  const familia = await usuario();
  const com = await usuario(['comision']);
  await como(db, familia, 'select cargar_chico($1, $2, $3, $4)', ['41234567', 'Juan', 'Pérez', '2015-03-01']);
  await como(db, com, 'select importar_padron($1, true)', [
    JSON.stringify([{ dni: '42345678', nombre: 'Ana', apellido: 'Gómez', fecha_nacimiento: '2014-05-20' }]),
  ], 'aal2');
  const { rows } = await db.query<{ t: string }>('select row_to_json(c)::text as t from chicos c');
  const todo = rows.map((r) => r.t).join('\n');
  expect(rows).toHaveLength(2);
  for (const secreto of ['41234567', '42345678', '2015-03-01', '2014-05-20']) expect(todo).not.toContain(secreto);
  const { rows: columnas } = await db.query<{ c: string }>(
    "select column_name as c from information_schema.columns where table_name = 'chicos' and column_name in ('dni', 'fecha_nacimiento')",
  );
  expect(columnas).toEqual([]);
});

it('las claves están en Vault y no son iguales entre sí', async () => {
  const { rows } = await db.query<{ name: string; decrypted_secret: string }>(
    "select name, decrypted_secret from vault.decrypted_secrets where name like 'talleres_clave_%' order by name",
  );
  expect(rows.map((r) => r.name)).toEqual(['talleres_clave_datos', 'talleres_clave_huella']);
  expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.decrypted_secret))).toBe(true);
  expect(rows[0].decrypted_secret).not.toBe(rows[1].decrypted_secret);
});

it('nadie logueado ni anónimo puede usar cifrar, descifrar ni huella_dni', async () => {
  const adm = await usuario(['admin']);
  for (const sql of ["select cifrar('1')", "select descifrar(cifrar('1'))", "select huella_dni('12345678')"]) {
    await expect(como(db, adm, sql, [], 'aal2')).rejects.toThrow(/permission denied/);
    await expect(como(db, null, sql)).rejects.toThrow(/permission denied/);
  }
});

it('la clave del servidor (service_role) tampoco puede usarlas', async () => {
  for (const sql of ["select cifrar('1')", "select descifrar(cifrar('1'))", "select huella_dni('12345678')"]) {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        await tx.query(sql);
      }),
    ).rejects.toThrow(/permission denied/);
  }
});

describe('comisión', () => {
  let com: string;
  let chico: string;

  beforeAll(async () => {
    com = await usuario(['comision']);
    chico = (await insertarChico(db, '43456789', { fecha: '2016-07-08' })).id;
  });

  it('lee el padrón con los últimos 3 números del DNI', async () => {
    const filas = await como(db, com, 'select dni_final from chicos where id = $1', [chico], 'aal2');
    expect(filas).toEqual([{ dni_final: '789' }]);
  });

  it('no puede leer las columnas cifradas', async () => {
    for (const columna of ['dni_cifrado', 'dni_huella', 'fecha_cifrada']) {
      await expect(como(db, com, `select ${columna} from chicos`, [], 'aal2')).rejects.toThrow(/permission denied/);
    }
  });

  it('el detalle trae el DNI tapado y la fecha', async () => {
    const filas = await como(db, com, 'select dni, fecha_nacimiento::text as fecha from detalle_chico($1)', [chico], 'aal2');
    expect(filas).toEqual([{ dni: '**.***.789', fecha: '2016-07-08' }]);
  });

  it('busca por DNI completo', async () => {
    const buscar = (d: string) => como<{ id: string | null }>(db, com, 'select buscar_chico_por_dni($1) as id', [d], 'aal2');
    expect(await buscar('43456789')).toEqual([{ id: chico }]);
    expect(await buscar('99999999')).toEqual([{ id: null }]);
  });

  it('la familia y la comisión sin dos pasos no buscan ni ven el detalle', async () => {
    const familia = await usuario();
    for (const [u, aal] of [[familia, 'aal1'], [com, 'aal1']]) {
      await expect(como(db, u, 'select buscar_chico_por_dni($1)', ['43456789'], aal)).rejects.toThrow(SIN_PERMISO);
      await expect(como(db, u, 'select * from detalle_chico($1)', [chico], aal)).rejects.toThrow(SIN_PERMISO);
    }
  });
});

it('migra los socios que ya estaban y respeta una clave que ya existía', async () => {
  const vieja = await nuevaBase(CIFRADO);
  try {
    await vieja.query(
      `insert into chicos (dni, nombre, apellido, fecha_nacimiento, estado) values
       ('1234567', 'Ana', 'Paz', '2012-01-02', 'activo'), ('23456789', 'Beto', 'Sosa', '2013-04-05', 'pendiente')`,
    );
    await vieja.query("select vault.create_secret('clave-previa', 'talleres_clave_datos')");
    await aplicarMigraciones(vieja, CIFRADO);
    const { rows } = await vieja.query<{ nombre: string; dni: string; fecha: string; dni_final: string; encontrado: boolean }>(
      `select nombre, extensions.pgp_sym_decrypt(dni_cifrado, 'clave-previa') as dni,
              extensions.pgp_sym_decrypt(fecha_cifrada, 'clave-previa') as fecha, dni_final,
              dni_huella = huella_dni(extensions.pgp_sym_decrypt(dni_cifrado, 'clave-previa')) as encontrado
       from chicos order by nombre`,
    );
    expect(rows).toEqual([
      { nombre: 'Ana', dni: '1234567', fecha: '2012-01-02', dni_final: '567', encontrado: true },
      { nombre: 'Beto', dni: '23456789', fecha: '2013-04-05', dni_final: '789', encontrado: true },
    ]);
  } finally {
    await vieja.close();
  }
});
