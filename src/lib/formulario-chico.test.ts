import { armarFecha, limpiarDni } from './formulario-chico';

describe('limpiarDni', () => {
  it('saca puntos y espacios', () => {
    expect(limpiarDni('45.123 456')).toBe('45123456');
    expect(limpiarDni(' 9.876.543 ')).toBe('9876543');
  });
});

describe('armarFecha', () => {
  it('arma AAAA-MM-DD con ceros', () => {
    expect(armarFecha('5', '3', '2016')).toBe('2016-03-05');
    expect(armarFecha('31', '12', '2015')).toBe('2015-12-31');
  });
  it('acepta el 29 de febrero solo en año bisiesto', () => {
    expect(armarFecha('29', '2', '2016')).toBe('2016-02-29');
    expect(armarFecha('29', '2', '2015')).toBeNull();
  });
  it('rechaza fechas que no existen o están incompletas', () => {
    expect(armarFecha('31', '4', '2016')).toBeNull();
    expect(armarFecha('0', '4', '2016')).toBeNull();
    expect(armarFecha('1', '13', '2016')).toBeNull();
    expect(armarFecha('', '4', '2016')).toBeNull();
    expect(armarFecha('1', '4', '16')).toBeNull();
    expect(armarFecha('1a', '4', '2016')).toBeNull();
  });
});
