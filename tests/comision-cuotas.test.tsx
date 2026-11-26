import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Cuotas from '@/app/comision/cuotas';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, []) }));

const rpc = jest.mocked(supabase.rpc);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.from).mockImplementation(((t: string) => ({
    select: () => ({
      order: () => Promise.resolve({ data: t === 'categorias' ? [{ id: 1, nombre: '2016' }] : [{ id: 5, nombre: 'Común', monto: 12345, activo: true }], error: null }),
    }),
  })) as never);
});

it('lista con monto formateado y crea un tipo leyendo el monto como se escribe', async () => {
  rpc.mockResolvedValue({ data: 6, error: null } as never);
  await render(<Cuotas />);
  expect(await screen.findByText('$ 12.345,00')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Nombre del tipo de cuota'), 'Hermanos');
  await fireEvent.changeText(screen.getByLabelText('Monto'), '9.500,50');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar tipo de cuota' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('guardar_tipo_cuota', { p_id: null, p_nombre: 'Hermanos', p_monto: 9500.5, p_activo: true }));
});

it('con un monto inválido avisa y no llama', async () => {
  await render(<Cuotas />);
  await screen.findByText('$ 12.345,00');
  await fireEvent.changeText(screen.getByLabelText('Monto'), 'mucho');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar tipo de cuota' }));
  expect(screen.getByText('Revisá el monto.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('si la base rechaza, muestra el mensaje y conserva lo escrito', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'Ya hay un tipo de cuota con ese nombre.', code: 'P0001' } } as never);
  await render(<Cuotas />);
  await screen.findByText('$ 12.345,00');
  await fireEvent.changeText(screen.getByLabelText('Nombre del tipo de cuota'), 'Común');
  await fireEvent.changeText(screen.getByLabelText('Monto'), '100');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar tipo de cuota' }));
  expect(await screen.findByText('Ya hay un tipo de cuota con ese nombre.')).toBeTruthy();
  expect(screen.getByLabelText('Nombre del tipo de cuota').props.value).toBe('Común');
});
