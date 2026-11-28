import { inicioSegunRoles } from './rutas';

describe('inicioSegunRoles', () => {
  it('admin va a admin, aunque tenga otros roles', () => {
    expect(inicioSegunRoles(['profe', 'admin', 'comision'])).toBe('/admin');
  });
  it('comisión va a comisión', () => {
    expect(inicioSegunRoles(['store', 'comision'])).toBe('/comision');
  });
  it('store va a su panel, salvo que sea también comisión o admin', () => {
    expect(inicioSegunRoles(['store'])).toBe('/store');
    expect(inicioSegunRoles(['profe', 'store'])).toBe('/store');
  });
  it('profe va a familia', () => {
    expect(inicioSegunRoles(['profe'])).toBe('/familia');
  });
  it('sin roles va a familia', () => {
    expect(inicioSegunRoles([])).toBe('/familia');
  });
});
