import { agruparSecreto, qrComoUrl } from './dos-pasos';

describe('qrComoUrl', () => {
  it('codifica el SVG que va después de la primera coma', () => {
    expect(qrComoUrl('data:image/svg+xml;utf-8,<svg fill="#000"/>')).toBe('data:image/svg+xml;utf-8,%3Csvg%20fill%3D%22%23000%22%2F%3E');
  });

  it('las comas dentro del SVG también se codifican', () => {
    expect(qrComoUrl('data:image/svg+xml;utf-8,<svg a="1,2"/>')).toBe('data:image/svg+xml;utf-8,%3Csvg%20a%3D%221%2C2%22%2F%3E');
  });
});

describe('agruparSecreto', () => {
  it('separa de a 4', () => {
    expect(agruparSecreto('ABCDEFGHIJ')).toBe('ABCD EFGH IJ');
    expect(agruparSecreto('')).toBe('');
  });
});
