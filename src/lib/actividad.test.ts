import { lineaActividad, nombreTipo } from './actividad';

describe('lineaActividad', () => {
  it('un cobro dice qué cobró, de quién y cuánto', () => {
    expect(lineaActividad('cobro_efectivo', { conceptos: ['Cuota marzo 2027', 'Seguro'], total: 15000, chico: 'Pérez, Juan' })).toBe(
      'Cobró Cuota marzo 2027, Seguro de Pérez, Juan · $ 15.000,00',
    );
  });
  it('sin el nombre del chico igual se lee', () => {
    expect(lineaActividad('cobro_efectivo', { conceptos: ['Cuota marzo 2027'], total: 15000 })).toBe('Cobró Cuota marzo 2027 · $ 15.000,00');
    expect(lineaActividad('chico_baja', {})).toBe('Dio de baja a un socio');
  });
  it('un mes habilitado, un extra y un perdón', () => {
    expect(lineaActividad('mes_habilitado', { periodo: '2027-03-01', cargos_creados: 120 })).toBe('Habilitó marzo 2027 · 120 cargos');
    expect(lineaActividad('mes_habilitado', { periodo: '2027-03-01', cargos_creados: 1 })).toBe('Habilitó marzo 2027 · 1 cargo');
    expect(lineaActividad('extra_agregado', { periodo: '2027-03-01', concepto: 'Seguro', monto: 3500.5, cargos_creados: 2 })).toBe(
      'Agregó el extra Seguro a marzo 2027 · $ 3.500,50 · 2 cargos',
    );
    expect(lineaActividad('deuda_perdonada', { cargos: [1, 2], total: 30000, motivo: 'Beca' })).toBe('Perdonó 2 cargos · $ 30.000,00. Motivo: Beca');
  });
  it('el reglamento y los datos del club', () => {
    expect(lineaActividad('reglamento_publicado', { version: 3 })).toBe('Publicó la versión 3 del reglamento');
    expect(lineaActividad('dato_club_guardado', { clave: 'whatsapp_club', borrado: false })).toBe('Cambió el WhatsApp del club');
    expect(lineaActividad('dato_club_guardado', { clave: 'cobertura_medica', borrado: true })).toBe('Borró la cobertura médica');
  });
  it('un tipo que no conoce se lee igual y no rompe', () => {
    expect(lineaActividad('algo_nuevo_raro', { x: 1 })).toBe('Algo nuevo raro');
    expect(nombreTipo('algo_nuevo_raro')).toBe('Algo nuevo raro');
    expect(nombreTipo('cobro_efectivo')).toBe('Cobros en efectivo');
  });
  it('un texto con HTML queda como texto', () => {
    expect(lineaActividad('deuda_perdonada', { cargos: [1], total: 1, motivo: '<b>x</b>' })).toContain('<b>x</b>');
  });
});
