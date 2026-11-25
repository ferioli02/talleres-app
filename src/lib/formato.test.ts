import { formatearMonto } from './formato';

describe('formatearMonto', () => {
  it('usa punto de miles, coma decimal y dos decimales', () => {
    expect(formatearMonto(12345)).toBe('$ 12.345,00');
    expect(formatearMonto(1500.5)).toBe('$ 1.500,50');
    expect(formatearMonto(0)).toBe('$ 0,00');
  });
});
