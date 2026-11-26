import { readSheet } from 'read-excel-file/node';

import { filasDesdeExcel, filasParaExcel, mensajesDeErrores, neutralizar, nombreArchivo } from './excel';

const encabezados = ['DNI', 'Apellido', 'Nombre', 'Fecha de nacimiento', 'Categoría', 'Tipo de cuota', 'Número de socio'];

describe('neutralizar', () => {
  it.each(['=1+1', '+54', '-1', '@usuario', '\tx', '\rx'])('antepone una comilla a %j', (v) => {
    expect(neutralizar(v)).toBe(`'${v}`);
  });
  it('deja igual el texto común y el vacío', () => {
    expect(neutralizar('Pérez')).toBe('Pérez');
    expect(neutralizar('')).toBe('');
  });
});

describe('filasDesdeExcel', () => {
  it('lee con los encabezados en otro orden, sin importar mayúsculas ni acentos', () => {
    const r = filasDesdeExcel([
      ['NOMBRE', 'dni', 'apellido', 'FECHA DE NACIMIENTO', 'categoria', 'tipo de cuota', 'numero de socio'],
      ['Ana', '12345678', 'Paz', '2015-04-05', '2015', 'Completa', '7'],
    ]);
    expect(r.errores).toEqual([]);
    expect(r.filas).toEqual([
      { dni: '12345678', apellido: 'Paz', nombre: 'Ana', fecha_nacimiento: '2015-04-05', categoria: '2015', tipo_cuota: 'Completa', numero_socio: '7' },
    ]);
  });

  it('pasa la fecha como número de Excel a AAAA-MM-DD', () => {
    const r = filasDesdeExcel([encabezados, ['12345678', 'Paz', 'Ana', 42005, '', '', '']]);
    expect(r.filas[0].fecha_nacimiento).toBe('2015-01-01');
  });

  it('pasa la fecha como Date y como texto DD/MM/AAAA', () => {
    const r = filasDesdeExcel([
      encabezados,
      ['12345678', 'Paz', 'Ana', new Date(Date.UTC(2012, 2, 14)), '', '', ''],
      ['12345679', 'Paz', 'Eva', '5/4/2015', '', '', ''],
    ]);
    expect(r.filas.map((f) => f.fecha_nacimiento)).toEqual(['2012-03-14', '2015-04-05']);
  });

  it('saca puntos y espacios del DNI, también si viene como número', () => {
    const r = filasDesdeExcel([
      encabezados,
      ['12.345.678', 'Paz', 'Ana', '2015-04-05', '', '', ''],
      [' 1234 5679 ', 'Paz', 'Eva', '2015-04-05', '', '', ''],
      [12345680, 'Paz', 'Eli', '2015-04-05', '', '', ''],
    ]);
    expect(r.filas.map((f) => f.dni)).toEqual(['12345678', '12345679', '12345680']);
  });

  it('avisa si falta una columna obligatoria', () => {
    const r = filasDesdeExcel([['DNI', 'Apellido', 'Nombre'], ['1', 'a', 'b']]);
    expect(r.errores).toEqual(['Falta la columna Fecha de nacimiento.']);
    expect(r.filas).toEqual([]);
  });

  it('las columnas opcionales pueden faltar y las celdas vacías quedan vacías', () => {
    const r = filasDesdeExcel([['DNI', 'Apellido', 'Nombre', 'Fecha de nacimiento'], ['12345678', 'Paz', 'Ana', '2015-04-05']]);
    expect(r.filas[0]).toMatchObject({ categoria: '', tipo_cuota: '', numero_socio: '' });
  });

  it('descarta las filas vacías del final pero conserva las del medio para que los números coincidan', () => {
    const r = filasDesdeExcel([encabezados, ['12345678', 'Paz', 'Ana', '2015-04-05'], [null, null], ['12345679', 'Paz', 'Eva', '2015-04-05'], [null, ''], []]);
    expect(r.filas).toHaveLength(3);
    expect(r.filas[1].dni).toBe('');
  });

  it('un archivo con solo encabezados no tiene filas', () => {
    expect(filasDesdeExcel([encabezados]).errores).toEqual(['El archivo no tiene filas.']);
    expect(filasDesdeExcel([encabezados, [null, null]]).errores).toEqual(['El archivo no tiene filas.']);
  });

  it('rechaza más de 2000 filas', () => {
    const muchas = [encabezados, ...Array.from({ length: 2001 }, () => ['12345678', 'Paz', 'Ana', '2015-04-05'])];
    expect(filasDesdeExcel(muchas).errores).toEqual(['El archivo tiene más de 2000 filas. Dividilo en partes.']);
    expect(filasDesdeExcel(muchas.slice(0, 2001)).errores).toEqual([]);
  });

  it('saca la comilla que puso la exportación delante de = + - @', () => {
    const r = filasDesdeExcel([encabezados, ['12345678', "'=cmd", "'@x", '2015-04-05', '', "'-a", ''], ['12345679', "O'Brien", "'Ana", '2015-04-05', '', '', '']]);
    expect(r.filas[0]).toMatchObject({ apellido: '=cmd', nombre: '@x', tipo_cuota: '-a' });
    expect(r.filas[1]).toMatchObject({ apellido: "O'Brien", nombre: "'Ana" });
  });

  it('una fecha vuelve al mismo día con la exportación, en cualquier zona horaria', () => {
    const [, fila] = filasParaExcel([{ numero_socio: 1, dni: '1', apellido: 'a', nombre: 'b', fecha_nacimiento: '2015-01-01', categoria: null, tipo_cuota: null, estado: 'activo' }]);
    const fecha = (fila[4] as { value: Date }).value;
    expect(filasDesdeExcel([encabezados, ['1', 'a', 'b', fecha]]).filas[0].fecha_nacimiento).toBe('2015-01-01');
  });

  it('lee el Excel de ejemplo', async () => {
    const r = filasDesdeExcel(await readSheet('docs/demo/padron-demo.xlsx'));
    expect(r.errores).toEqual([]);
    expect(r.filas).toHaveLength(20);
    expect(r.filas[0]).toEqual({
      dni: '99000101', apellido: 'Gómez', nombre: 'Valentina', fecha_nacimiento: '2012-03-14', categoria: '2012', tipo_cuota: 'Completa', numero_socio: '101',
    });
    expect(r.filas.every((f) => /^\d{4}-\d{2}-\d{2}$/.test(f.fecha_nacimiento))).toBe(true);
  });
});

describe('mensajesDeErrores', () => {
  it('suma uno a la fila por el encabezado', () => {
    expect(mensajesDeErrores([{ fila: 1, motivo: 'DNI inválido.' }])).toEqual(['Fila 2: DNI inválido.']);
  });
  it('muestra hasta 50 y cuenta el resto', () => {
    const m = mensajesDeErrores(Array.from({ length: 53 }, (_, i) => ({ fila: i + 1, motivo: 'x' })));
    expect(m).toHaveLength(51);
    expect(m[50]).toBe('y 3 más');
  });
});

describe('filasParaExcel', () => {
  const chico = { numero_socio: 5, dni: '12345678', apellido: '=cmd', nombre: '@x', fecha_nacimiento: '2015-04-05', categoria: null, tipo_cuota: 'Completa', estado: 'baja' as const };
  it('pone los encabezados, neutraliza el texto, deja fechas reales y estado en castellano', () => {
    const [cab, fila] = filasParaExcel([chico]);
    expect(cab.map((c) => (c as { value: string }).value)).toEqual(['Número de socio', 'DNI', 'Apellido', 'Nombre', 'Fecha de nacimiento', 'Categoría', 'Tipo de cuota', 'Estado']);
    const v = fila.map((c) => (c as { value: unknown }).value);
    expect(v).toEqual([5, '12345678', "'=cmd", "'@x", new Date(Date.UTC(2015, 3, 5)), '', 'Completa', 'Dado de baja']);
  });
});

it('nombreArchivo', () => {
  expect(nombreArchivo(new Date(2026, 10, 26))).toBe('padron-talleres-2026-11-26.xlsx');
});
