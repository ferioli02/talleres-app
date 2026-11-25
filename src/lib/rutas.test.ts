import { inicioSegunRoles } from './rutas';

describe('inicioSegunRoles', () => {
  it('admin va a admin, aunque tenga otros roles', () => {
    expect(inicioSegunRoles(['profe', 'admin', 'comision'])).toBe('/(admin)');
  });
  it('comisión va a comisión', () => {
    expect(inicioSegunRoles(['store', 'comision'])).toBe('/(comision)');
  });
  it('store y profe van a familia', () => {
    expect(inicioSegunRoles(['store'])).toBe('/(familia)');
    expect(inicioSegunRoles(['profe'])).toBe('/(familia)');
  });
  it('sin roles va a familia', () => {
    expect(inicioSegunRoles([])).toBe('/(familia)');
  });
});
