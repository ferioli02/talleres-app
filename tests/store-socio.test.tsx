import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Socio from '@/app/store/socio/[id]';
import { supabase } from '@/lib/supabase';

let mockParams: Record<string, string> = { id: 'c1', nombre: 'Pérez, Juan', socio: '7' };
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (f: () => void) => require('react').useEffect(f, []),
  Link: ({ children }: { children: unknown }) => children,
}));

const rpc = jest.mocked(supabase.rpc);

const deuda = [
  { cargo_id: 11, concepto: 'Cuota marzo 2027', monto: 12345, vence: '2000-03-10', es_extra: false },
  { cargo_id: 12, concepto: 'Seguro', monto: 3000.5, vence: '2000-03-10', es_extra: true },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: 'c1', nombre: 'Pérez, Juan', socio: '7' };
  rpc.mockImplementation((async (f: string) => ({ data: f === 'estado_cuenta' ? deuda : 1, error: null })) as never);
});

it('muestra el nombre, el número y lo que debe', async () => {
  await render(<Socio />);
  expect(await screen.findByText('Cuota marzo 2027')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('estado_cuenta', { p_chico: 'c1' });
  expect(screen.getByText('Pérez, Juan')).toBeTruthy();
  expect(screen.getByText('Socio 7')).toBeTruthy();
  expect(screen.getByText('Seguro')).toBeTruthy();
});

it('cobra en efectivo lo marcado, con confirmación', async () => {
  await render(<Socio />);
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Cuota marzo 2027, $ 12.345,00' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cobrar en efectivo' }));
  expect(rpc).not.toHaveBeenCalledWith('cobrar_efectivo', expect.anything());
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Cobrar en efectivo' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('cobrar_efectivo', { p_chico: 'c1', p_cargos: [11] }));
  expect(await screen.findByText('Cobro anotado: $ 12.345,00.')).toBeTruthy();
});

it('no ofrece perdonar deuda (solo la comisión)', async () => {
  await render(<Socio />);
  await screen.findByText('Cuota marzo 2027');
  expect(screen.queryByText(/perdon/i)).toBeNull();
});

it('sin nombre ni número en la ruta, el título es "Socio"', async () => {
  mockParams = { id: 'c1' };
  await render(<Socio />);
  expect(await screen.findByRole('header', { name: 'Socio' })).toBeTruthy();
  expect(screen.queryByText(/^Socio \d/)).toBeNull();
});
