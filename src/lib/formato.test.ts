import { fechaCorta, formatearFecha, formatearMonto, leerFecha } from './formato';

describe('formatearMonto', () => {
  it('usa punto de miles, coma decimal y dos decimales', () => {
    expect(formatearMonto(12345)).toBe('$ 12.345,00');
    expect(formatearMonto(1500.5)).toBe('$ 1.500,50');
    expect(formatearMonto(0)).toBe('$ 0,00');
  });
});

describe('fechaCorta', () => {
  it('pasa AAAA-MM-DD a DD/MM/AAAA', () => {
    expect(fechaCorta('2027-03-10')).toBe('10/03/2027');
  });
});

describe('formatearFecha', () => {
  it('muestra día y hora de Argentina (UTC-3)', () => {
    expect(formatearFecha('2026-11-28T02:30:00Z')).toBe('27/11/2026 23:30');
  });
});

describe('leerFecha', () => {
  it('acepta AAAA-MM-DD y DD/MM/AAAA', () => {
    expect(leerFecha('2026-11-27')).toBe('2026-11-27');
    expect(leerFecha(' 27/11/2026 ')).toBe('2026-11-27');
    expect(leerFecha('7/1/2026')).toBe('2026-01-07');
  });
  it('rechaza fechas que no existen o no se entienden', () => {
    expect(leerFecha('31/02/2026')).toBeNull();
    expect(leerFecha('ayer')).toBeNull();
    expect(leerFecha('')).toBeNull();
  });
});
