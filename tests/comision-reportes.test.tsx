import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import Reportes from '@/app/comision/reportes';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/lib/excel-web', () => ({ descargarExcel: jest.fn(), leerExcel: jest.fn() }));
jest.mock('@/lib/imprimir-web', () => ({ imprimir: jest.fn() }));
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, [f]) }));

const rpc = jest.mocked(supabase.rpc);
const { descargarExcel } = jest.requireMock('@/lib/excel-web');
const { imprimir } = jest.requireMock('@/lib/imprimir-web');

const pago = (i: number, o: object = {}) => ({
  pago_id: i, fecha: '2026-11-20T15:00:00Z', chico: `Socio${i}, N`, numero_socio: i, medio: 'efectivo', cobro: 'store', conceptos: ['Cuota noviembre 2026'], total: 1000, a_devolver: false, ...o,
});
const moroso = (i: number) => ({ chico_id: `c${i}`, numero_socio: i, apellido: `Ap${i}`, nombre: 'N', categoria: '2016', meses: 2, total: 30000, desde: '2026-09-01' });

// rpc(...).range(desde, hasta): cada nombre devuelve sus páginas en orden.
function respuestas(pagos: unknown[][], morosos: unknown[][]) {
  const rangos: Record<string, [number, number][]> = { historial_pagos: [], morosos: [] };
  rpc.mockImplementation(((nombre: 'historial_pagos' | 'morosos') => ({
    range: (a: number, b: number) => {
      rangos[nombre].push([a, b]);
      const paginas = nombre === 'morosos' ? morosos : pagos;
      return Promise.resolve({ data: paginas[rangos[nombre].length - 1] ?? [], error: null });
    },
  })) as never);
  return rangos;
}

const web = Platform.OS;
beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'web';
  imprimir.mockReturnValue(true);
});
afterAll(() => {
  Platform.OS = web;
});

it('la tesorería pide los pagos del mes actual, sin los que se devuelven, y muestra los totales por medio', async () => {
  respuestas([[pago(1), pago(2, { medio: 'mercadopago', cobro: 'familia', total: 2500.5 })]], [[]]);
  await render(<Reportes />);
  expect(await screen.findByText('2 pagos, $ 3.500,50')).toBeTruthy();
  const hoy = new Date();
  const periodo = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
  const [nombre, args] = rpc.mock.calls.find(([n]) => n === 'historial_pagos') as [string, Record<string, unknown>];
  expect(nombre).toBe('historial_pagos');
  expect(args).toMatchObject({ p_desde: periodo, p_a_devolver: false });
  expect(String(args.p_hasta)).toMatch(new RegExp(`^${periodo.slice(0, 8)}(28|29|30|31)$`));
  expect(screen.getByText('En efectivo: $ 1.000,00')).toBeTruthy();
  expect(screen.getByText('Con Mercado Pago: $ 2.500,50')).toBeTruthy();
});

it('elegir otro mes vuelve a pedir con las fechas de ese mes', async () => {
  respuestas([[pago(1)]], [[]]);
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  const anterior = new Date();
  anterior.setMonth(anterior.getMonth() - 1, 1);
  const periodos = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const nombre = `${periodos[anterior.getMonth()]} ${anterior.getFullYear()}`;
  await fireEvent.press(screen.getByRole('button', { name: `Mes ${nombre}` }));
  await waitFor(() => {
    const ultima = [...rpc.mock.calls].reverse().find(([n]) => n === 'historial_pagos');
    expect((ultima?.[1] as { p_desde: string }).p_desde).toBe(`${anterior.getFullYear()}-${String(anterior.getMonth() + 1).padStart(2, '0')}-01`);
  });
});

it('pide de a 1000 pagos hasta una página corta', async () => {
  const rangos = respuestas([Array.from({ length: 1000 }, (_, i) => pago(i + 1)), [pago(1001)]], [[]]);
  await render(<Reportes />);
  expect(await screen.findByText('1001 pagos, $ 1.001.000,00')).toBeTruthy();
  expect(rangos.historial_pagos).toEqual([[0, 999], [1000, 1999]]);
});

it('Bajar Excel de tesorería llama a la descarga con las columnas y un nombre por mes', async () => {
  respuestas([[pago(1)]], [[]]);
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  await fireEvent.press(screen.getByRole('button', { name: 'Reporte de tesorería: bajar Excel' }));
  await waitFor(() => expect(descargarExcel).toHaveBeenCalledTimes(1));
  const [filas, nombre] = descargarExcel.mock.calls[0];
  expect(filas[0].map((c: { value: string }) => c.value)).toEqual(['Fecha', 'Socio', 'Número de socio', 'Medio', 'Quién cobró', 'Conceptos', 'Total']);
  expect(nombre).toMatch(/^tesoreria-talleres-\d{4}-\d{2}\.xlsx$/);
});

it('Imprimir de tesorería abre la hoja con el título, los pagos y los totales', async () => {
  respuestas([[pago(1)]], [[]]);
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  await fireEvent.press(screen.getByRole('button', { name: 'Reporte de tesorería: imprimir o guardar en PDF' }));
  expect(imprimir).toHaveBeenCalledTimes(1);
  const html = imprimir.mock.calls[0][0] as string;
  expect(html).toContain('Reporte de tesorería');
  expect(html).toContain('Socio1, N (socio 1)');
  expect(html).toContain('$ 1.000,00');
});

it('si el navegador bloquea la hoja para imprimir, lo dice', async () => {
  respuestas([[pago(1)]], [[]]);
  imprimir.mockReturnValue(false);
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  await fireEvent.press(screen.getByRole('button', { name: 'Reporte de tesorería: imprimir o guardar en PDF' }));
  expect(await screen.findByText('El navegador no dejó abrir la hoja para imprimir. Permitilo y probá de nuevo.')).toBeTruthy();
});

it('la morosidad pide a todos, cuenta socios y total, y baja Excel con sus columnas', async () => {
  respuestas([[]], [[moroso(1), moroso(2)]]);
  await render(<Reportes />);
  expect(await screen.findByText('2 socios deben, $ 60.000,00')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('morosos', { p_grupo: null });
  await fireEvent.press(screen.getByRole('button', { name: 'Reporte de morosidad: bajar Excel' }));
  await waitFor(() => expect(descargarExcel).toHaveBeenCalledTimes(1));
  const [filas, nombre] = descargarExcel.mock.calls[0];
  expect(filas[0].map((c: { value: string }) => c.value)).toEqual(['Número de socio', 'Apellido', 'Nombre', 'Categoría', 'Meses que debe', 'Debe desde', 'Total']);
  expect(filas).toHaveLength(3);
  expect(nombre).toMatch(/^morosidad-talleres-\d{4}-\d{2}-\d{2}\.xlsx$/);
});

it('Imprimir de morosidad abre la hoja con los socios y sin DNI', async () => {
  respuestas([[]], [[moroso(1)]]);
  await render(<Reportes />);
  await screen.findByText('1 socio debe, $ 30.000,00');
  await fireEvent.press(screen.getByRole('button', { name: 'Reporte de morosidad: imprimir o guardar en PDF' }));
  const html = imprimir.mock.calls[0][0] as string;
  expect(html).toContain('Reporte de morosidad');
  expect(html).toContain('Ap1, N');
  expect(html).toContain('septiembre 2026');
  expect(html).not.toMatch(/dni/i);
});

it('sin pagos ni morosos lo dice y no deja bajar nada', async () => {
  respuestas([[]], [[]]);
  await render(<Reportes />);
  expect(await screen.findByText(/^No hay pagos en /)).toBeTruthy();
  expect(await screen.findByText('Nadie tiene cuotas vencidas.')).toBeTruthy();
  for (const nombre of ['Reporte de tesorería: bajar Excel', 'Reporte de morosidad: imprimir o guardar en PDF']) {
    expect(screen.getByRole('button', { name: nombre })).toBeDisabled();
  }
});

it('si la base falla muestra el error y deja reintentar', async () => {
  rpc.mockImplementation((() => ({ range: () => Promise.resolve({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } }) })) as never);
  await render(<Reportes />);
  expect((await screen.findAllByText('No tenés permiso para hacer esto.')).length).toBe(2);
  expect(screen.getAllByRole('button', { name: 'Reintentar' })).toHaveLength(2);
});

it('si falla la descarga del Excel avisa', async () => {
  respuestas([[pago(1)]], [[]]);
  descargarExcel.mockRejectedValueOnce(new Error('boom'));
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  await fireEvent.press(screen.getByRole('button', { name: 'Reporte de tesorería: bajar Excel' }));
  expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
});

it('en el celular no hay botones y avisa', async () => {
  Platform.OS = 'ios';
  respuestas([[pago(1)]], [[]]);
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  expect(screen.getAllByText('Los reportes se bajan desde la compu.')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: /bajar Excel/ })).toBeNull();
});

it('al cambiar de mes no se puede bajar ni imprimir hasta que llegan los pagos de ese mes', async () => {
  respuestas([[pago(1)]], [[]]);
  await render(<Reportes />);
  await screen.findByText('1 pago, $ 1.000,00');
  rpc.mockImplementation((() => ({ range: () => new Promise(() => {}) })) as never);
  const anterior = new Date();
  anterior.setMonth(anterior.getMonth() - 1, 1);
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  await fireEvent.press(screen.getByRole('button', { name: `Mes ${meses[anterior.getMonth()]} ${anterior.getFullYear()}` }));
  expect(screen.getByRole('button', { name: 'Reporte de tesorería: bajar Excel' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Reporte de tesorería: imprimir o guardar en PDF' })).toBeDisabled();
});
