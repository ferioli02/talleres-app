import { filasMorosos, filasTesoreria, htmlParaImprimir, reporteMorosidad, reporteTesoreria, totalesPorMedio, type Moroso, type PagoReporte } from './reporte';

const pagos: PagoReporte[] = [
  { pago_id: 2, fecha: '2026-11-28T02:30:00Z', chico: 'Pérez, Juan', numero_socio: 7, medio: 'efectivo', cobro: 'store', conceptos: ['Cuota marzo 2027', 'Seguro'], total: 15345.5 },
  { pago_id: 1, fecha: '2026-11-20T15:00:00Z', chico: '=HYPERLINK("x")', numero_socio: 9, medio: 'mercadopago', cobro: 'familia', conceptos: ['Cuota marzo 2027'], total: 12345.1 },
];
const morosos: Moroso[] = [
  { chico_id: 'a', numero_socio: 7, apellido: 'Pérez', nombre: '@Juan', categoria: '2016', meses: 3, total: 45000, desde: '2026-09-01' },
  { chico_id: 'b', numero_socio: 9, apellido: 'Gómez', nombre: 'Lola', categoria: null, meses: 1, total: 15000.5, desde: '2026-11-01' },
];

const valor = (c: unknown) => (c && typeof c === 'object' && 'value' in c ? (c as { value: unknown }).value : c);

describe('totalesPorMedio', () => {
  it('suma por medio sin errores de centavos', () => {
    expect(totalesPorMedio(pagos)).toEqual({ efectivo: 15345.5, mercadopago: 12345.1, total: 27690.6 });
    expect(totalesPorMedio([])).toEqual({ efectivo: 0, mercadopago: 0, total: 0 });
  });
});

describe('filasTesoreria', () => {
  const filas = filasTesoreria(pagos);
  it('tiene las columnas esperadas en negrita', () => {
    expect(filas[0].map(valor)).toEqual(['Fecha', 'Socio', 'Número de socio', 'Medio', 'Quién cobró', 'Conceptos', 'Total']);
    expect(filas[0].every((c) => (c as { fontWeight: string }).fontWeight === 'bold')).toBe(true);
  });
  it('una fila por pago con los conceptos juntos y el total como número', () => {
    expect(filas[1].map(valor)).toEqual(['27/11/2026 23:30', 'Pérez, Juan', 7, 'Efectivo', 'Store', 'Cuota marzo 2027; Seguro', 15345.5]);
  });
  it('neutraliza lo que parece una fórmula', () => {
    expect(valor(filas[2][1])).toBe("'=HYPERLINK(\"x\")");
  });
  it('cierra con los totales por medio', () => {
    expect(filas.slice(-3).map((f) => [valor(f[0]), valor(f[6])])).toEqual([['Total efectivo', 15345.5], ['Total Mercado Pago', 12345.1], ['Total', 27690.6]]);
  });
  it('sin pagos queda el encabezado y los totales en cero', () => {
    expect(filasTesoreria([])).toHaveLength(5);
  });
});

describe('filasMorosos', () => {
  const filas = filasMorosos(morosos);
  it('tiene las columnas esperadas, sin DNI', () => {
    expect(filas[0].map(valor)).toEqual(['Número de socio', 'Apellido', 'Nombre', 'Categoría', 'Meses que debe', 'Debe desde', 'Total']);
  });
  it('una fila por socio, con el mes en castellano y el nombre neutralizado', () => {
    expect(filas[1].map(valor)).toEqual([7, 'Pérez', "'@Juan", '2016', 3, 'septiembre 2026', 45000]);
    expect(filas[2].map(valor)).toEqual([9, 'Gómez', 'Lola', '', 1, 'noviembre 2026', 15000.5]);
  });
});

describe('reportes para imprimir', () => {
  it('tesorería: filas y totales con formato de monto', () => {
    const r = reporteTesoreria(pagos, '2026-11-01');
    expect(r.subtitulo).toBe('noviembre 2026');
    expect(r.filas[0]).toEqual(['27/11/2026 23:30', 'Pérez, Juan (socio 7)', 'Efectivo', 'Store', 'Cuota marzo 2027, Seguro', '$ 15.345,50']);
    expect(r.totales).toEqual([['Efectivo', '$ 15.345,50'], ['Mercado Pago', '$ 12.345,10'], ['Total', '$ 27.690,60']]);
  });
  it('morosidad: cantidad de socios y total', () => {
    const r = reporteMorosidad(morosos, '28/11/2026');
    expect(r.filas[1]).toEqual(['9', 'Gómez, Lola', '-', '1', 'noviembre 2026', '$ 15.000,50']);
    expect(r.totales).toEqual([['Socios que deben', '2'], ['Total adeudado', '$ 60.000,50']]);
  });
  it('el HTML escapa todo lo que viene de la base', () => {
    const malo = { ...pagos[0], chico: '<img src=x onerror=alert(1)>', conceptos: ['"<script>"'] };
    const html = htmlParaImprimir(reporteTesoreria([malo], '2026-11-01'));
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('<th>Fecha</th>');
    expect(html).toContain('<title>Reporte de tesorería</title>');
  });
});
