import { nombrePeriodo, periodosParaElegir, ultimoDia, ultimosPeriodos, yaVencio } from './meses';

describe('nombrePeriodo', () => {
  it('escribe el mes en castellano', () => {
    expect(nombrePeriodo('2027-03-01')).toBe('marzo 2027');
    expect(nombrePeriodo('2026-12-01')).toBe('diciembre 2026');
  });
});

describe('periodosParaElegir', () => {
  it('va de dos meses atrás a cinco adelante, cruzando el año', () => {
    const p = periodosParaElegir(new Date(2026, 10, 27));
    expect(p[0]).toBe('2026-09-01');
    expect(p).toContain('2026-12-01');
    expect(p[p.length - 1]).toBe('2027-04-01');
    expect(p).toHaveLength(8);
  });
});

describe('yaVencio', () => {
  it('el día 10 todavía no venció; el 11 sí', () => {
    expect(yaVencio('2026-11-01', new Date(2026, 10, 10))).toBe(false);
    expect(yaVencio('2026-11-01', new Date(2026, 10, 11))).toBe(true);
    expect(yaVencio('2026-12-01', new Date(2026, 10, 27))).toBe(false);
  });
});

describe('ultimosPeriodos', () => {
  it('empieza en el mes actual y retrocede cruzando el año', () => {
    const p = ultimosPeriodos(new Date(2027, 1, 15), 4);
    expect(p).toEqual(['2027-02-01', '2027-01-01', '2026-12-01', '2026-11-01']);
    expect(ultimosPeriodos(new Date(2027, 1, 15))).toHaveLength(12);
  });
});

describe('ultimoDia', () => {
  it('da el último día del mes, también en febrero y en año bisiesto', () => {
    expect(ultimoDia('2026-11-01')).toBe('2026-11-30');
    expect(ultimoDia('2026-12-01')).toBe('2026-12-31');
    expect(ultimoDia('2027-02-01')).toBe('2027-02-28');
    expect(ultimoDia('2028-02-01')).toBe('2028-02-29');
  });
});
