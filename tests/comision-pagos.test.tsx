import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Pagos from '@/app/comision/pagos';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
// Como el real: si cambia la función, vuelve a leer.
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, [f]) }));

const rpc = jest.mocked(supabase.rpc);

const pagos = [
  { pago_id: 2, fecha: '2026-11-28T02:30:00Z', chico: 'Pérez, Juan', numero_socio: 7, medio: 'efectivo', cobro: 'store', conceptos: ['Cuota marzo 2027', 'Seguro'], total: 15345.5 },
  { pago_id: 1, fecha: '2026-11-20T15:00:00Z', chico: 'Gómez, Lola', numero_socio: 9, medio: 'mercadopago', cobro: 'familia', conceptos: ['Cuota marzo 2027'], total: 12345 },
];

beforeEach(() => {
  jest.clearAllMocks();
  rpc.mockResolvedValue({ data: pagos, error: null } as never);
});

const ultima = () => rpc.mock.calls[rpc.mock.calls.length - 1];

it('al entrar trae todo, sin filtros, y muestra cada pago con sus conceptos por separado', async () => {
  await render(<Pagos />);
  expect(await screen.findByText('Pérez, Juan (socio 7)')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('historial_pagos', { p_desde: null, p_hasta: null, p_medio: null, p_cobro: null, p_a_devolver: null });
  expect(screen.getByText('27/11/2026 23:30. Efectivo. Cobró: Store.')).toBeTruthy();
  expect(screen.getByText('20/11/2026 12:00. Mercado Pago. Cobró: Familia.')).toBeTruthy();
  expect(screen.getByText('Seguro')).toBeTruthy();
  expect(screen.getAllByText('Cuota marzo 2027')).toHaveLength(2);
});

it('muestra la cantidad y el total de lo filtrado', async () => {
  await render(<Pagos />);
  expect(await screen.findByText('2 pagos, $ 27.690,50 en total')).toBeTruthy();
  expect(screen.queryByText(/^Para devolver:/)).toBeNull();
});

it('filtrar por medio llama con ese medio', async () => {
  await render(<Pagos />);
  await screen.findByText('Pérez, Juan (socio 7)');
  await fireEvent.press(screen.getByRole('button', { name: 'Medio Efectivo' }));
  await waitFor(() => expect(ultima()).toEqual(['historial_pagos', { p_desde: null, p_hasta: null, p_medio: 'efectivo', p_cobro: null, p_a_devolver: null }]));
});

it('filtrar por quién cobró llama con ese valor, y Todos lo saca', async () => {
  await render(<Pagos />);
  await screen.findByText('Pérez, Juan (socio 7)');
  await fireEvent.press(screen.getByRole('button', { name: 'Quién cobró Store' }));
  await waitFor(() => expect(ultima()).toEqual(['historial_pagos', { p_desde: null, p_hasta: null, p_medio: null, p_cobro: 'store', p_a_devolver: null }]));
  await fireEvent.press(screen.getByRole('button', { name: 'Quién cobró Todos' }));
  await waitFor(() => expect(ultima()).toEqual(['historial_pagos', { p_desde: null, p_hasta: null, p_medio: null, p_cobro: null, p_a_devolver: null }]));
});

it('filtra por fechas escritas como día/mes/año', async () => {
  await render(<Pagos />);
  await screen.findByText('Pérez, Juan (socio 7)');
  await fireEvent.changeText(screen.getByLabelText('Desde (día/mes/año)'), '20/11/2026');
  await fireEvent.changeText(screen.getByLabelText('Hasta (día/mes/año)'), '27/11/2026');
  await fireEvent.press(screen.getByRole('button', { name: 'Filtrar por fecha' }));
  await waitFor(() => expect(ultima()).toEqual(['historial_pagos', { p_desde: '2026-11-20', p_hasta: '2026-11-27', p_medio: null, p_cobro: null, p_a_devolver: null }]));
});

it('una fecha que no existe avisa y no vuelve a leer', async () => {
  await render(<Pagos />);
  await screen.findByText('Pérez, Juan (socio 7)');
  rpc.mockClear();
  await fireEvent.changeText(screen.getByLabelText('Desde (día/mes/año)'), '31/02/2026');
  await fireEvent.press(screen.getByRole('button', { name: 'Filtrar por fecha' }));
  expect(screen.getByText('Revisá las fechas. Escribilas como 27/11/2026.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('un pago para devolver se ve marcado "Para devolver" y se puede filtrar', async () => {
  rpc.mockResolvedValue({ data: [{ ...pagos[1], a_devolver: true }, { ...pagos[0], a_devolver: false }], error: null } as never);
  await render(<Pagos />);
  expect(await screen.findAllByText('Para devolver')).toHaveLength(1);
  // lo que se devuelve no suma al total: va aparte
  expect(screen.getByText('2 pagos, $ 15.345,50 en total')).toBeTruthy();
  expect(screen.getByText('Para devolver: $ 12.345,00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Mostrar Solo para devolver' }));
  await waitFor(() => expect(ultima()).toEqual(['historial_pagos', { p_desde: null, p_hasta: null, p_medio: null, p_cobro: null, p_a_devolver: true }]));
});

it('sin pagos lo dice', async () => {
  rpc.mockResolvedValue({ data: [], error: null } as never);
  await render(<Pagos />);
  expect(await screen.findByText('No hay pagos con esos filtros.')).toBeTruthy();
});

it('si la base falla muestra el error y deja reintentar', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
  await render(<Pagos />);
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Pérez, Juan (socio 7)')).toBeTruthy();
});

it('los campos de fecha son de texto común (el teclado numérico no tiene la barra)', async () => {
  await render(<Pagos />);
  await screen.findByText('Pérez, Juan (socio 7)');
  expect(screen.getByLabelText('Desde (día/mes/año)').props.keyboardType).toBe('default');
  expect(screen.getByLabelText('Hasta (día/mes/año)').props.keyboardType).toBe('default');
});
