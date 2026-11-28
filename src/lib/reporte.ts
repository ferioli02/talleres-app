import type { SheetData } from 'write-excel-file/browser';

import { neutralizar } from './excel';
import { formatearFecha, formatearMonto } from './formato';
import { nombrePeriodo } from './meses';

export type PagoReporte = {
  pago_id: number;
  fecha: string;
  chico: string;
  numero_socio: number;
  medio: 'efectivo' | 'mercadopago';
  cobro: 'familia' | 'comision' | 'store';
  conceptos: string[];
  total: number;
};

export type Moroso = {
  chico_id: string;
  numero_socio: number;
  apellido: string;
  nombre: string;
  categoria: string | null;
  meses: number;
  total: number;
  desde: string;
};

const medios = { efectivo: 'Efectivo', mercadopago: 'Mercado Pago' };
const cobradores = { familia: 'Familia', comision: 'Comisión', store: 'Store' };

const centavos = (n: number) => Math.round(n * 100);

export function totalesPorMedio(pagos: PagoReporte[]) {
  const suma = (medio?: string) => pagos.filter((p) => !medio || p.medio === medio).reduce((s, p) => s + centavos(p.total), 0) / 100;
  return { efectivo: suma('efectivo'), mercadopago: suma('mercadopago'), total: suma() };
}

const texto = (v: string) => ({ value: neutralizar(v), type: String });
const negrita = (v: string) => ({ value: v, fontWeight: 'bold' as const });
const monto = (v: number) => ({ value: v, type: Number, format: '#,##0.00' });

export function filasTesoreria(pagos: PagoReporte[]): SheetData {
  const t = totalesPorMedio(pagos);
  return [
    ['Fecha', 'Socio', 'Número de socio', 'Medio', 'Quién cobró', 'Conceptos', 'Total'].map(negrita),
    ...pagos.map((p) => [
      texto(formatearFecha(p.fecha)),
      texto(p.chico),
      { value: p.numero_socio, type: Number },
      texto(medios[p.medio]),
      texto(cobradores[p.cobro]),
      texto(p.conceptos.join('; ')),
      monto(p.total),
    ]),
    [],
    [negrita('Total efectivo'), null, null, null, null, null, monto(t.efectivo)],
    [negrita('Total Mercado Pago'), null, null, null, null, null, monto(t.mercadopago)],
    [negrita('Total'), null, null, null, null, null, monto(t.total)],
  ];
}

export function filasMorosos(morosos: Moroso[]): SheetData {
  return [
    ['Número de socio', 'Apellido', 'Nombre', 'Categoría', 'Meses que debe', 'Debe desde', 'Total'].map(negrita),
    ...morosos.map((m) => [
      { value: m.numero_socio, type: Number },
      texto(m.apellido),
      texto(m.nombre),
      texto(m.categoria ?? ''),
      { value: m.meses, type: Number },
      texto(nombrePeriodo(m.desde)),
      monto(m.total),
    ]),
  ];
}

export type Reporte = { titulo: string; subtitulo: string; columnas: string[]; filas: string[][]; totales: [string, string][] };

export function reporteTesoreria(pagos: PagoReporte[], periodo: string): Reporte {
  const t = totalesPorMedio(pagos);
  return {
    titulo: 'Reporte de tesorería',
    subtitulo: nombrePeriodo(periodo),
    columnas: ['Fecha', 'Socio', 'Medio', 'Quién cobró', 'Conceptos', 'Total'],
    filas: pagos.map((p) => [formatearFecha(p.fecha), `${p.chico} (socio ${p.numero_socio})`, medios[p.medio], cobradores[p.cobro], p.conceptos.join(', '), formatearMonto(p.total)]),
    totales: [['Efectivo', formatearMonto(t.efectivo)], ['Mercado Pago', formatearMonto(t.mercadopago)], ['Total', formatearMonto(t.total)]],
  };
}

export function reporteMorosidad(morosos: Moroso[], hoy: string): Reporte {
  const total = morosos.reduce((s, m) => s + centavos(m.total), 0) / 100;
  return {
    titulo: 'Reporte de morosidad',
    subtitulo: `Al ${hoy}`,
    columnas: ['Socio', 'Apellido y nombre', 'Categoría', 'Meses', 'Debe desde', 'Total'],
    filas: morosos.map((m) => [String(m.numero_socio), `${m.apellido}, ${m.nombre}`, m.categoria ?? '-', String(m.meses), nombrePeriodo(m.desde), formatearMonto(m.total)]),
    totales: [['Socios que deben', String(morosos.length)], ['Total adeudado', formatearMonto(total)]],
  };
}

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const estilo = `
  body { font-family: Arial, Helvetica, sans-serif; color: #173B19; margin: 24px; }
  h1 { font-size: 22px; margin: 0; }
  p { margin: 4px 0 16px; font-size: 14px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th { text-align: left; border-bottom: 2px solid #173B19; padding: 6px 8px 6px 0; }
  td { border-bottom: 1px solid #C9D3C6; padding: 6px 8px 6px 0; vertical-align: top; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  .totales { margin-top: 16px; font-size: 14px; }
  .totales div { display: flex; gap: 16px; padding: 2px 0; }
  @page { margin: 14mm; }
`;

// Una página lista para imprimir. Todo lo que viene de la base va escapado: nada se muestra como HTML.
export function htmlParaImprimir(r: Reporte): string {
  const fila = (celdas: string[], etiqueta: 'td' | 'th') => `<tr>${celdas.map((c) => `<${etiqueta}>${escapar(c)}</${etiqueta}>`).join('')}</tr>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapar(r.titulo)}</title><style>${estilo}</style></head><body>
<h1>${escapar(`Talleres. ${r.titulo}`)}</h1><p>${escapar(r.subtitulo)}</p>
<table><thead>${fila(r.columnas, 'th')}</thead><tbody>${r.filas.map((f) => fila(f, 'td')).join('')}</tbody></table>
<div class="totales">${r.totales.map(([a, b]) => `<div><strong>${escapar(a)}</strong><span>${escapar(b)}</span></div>`).join('')}</div>
</body></html>`;
}
