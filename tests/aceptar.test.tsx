import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Aceptar from '@/app/(entrar)/aceptar';
import Reglamento from '@/app/(entrar)/reglamento';
import { supabase } from '@/lib/supabase';

const mockRefrescar = jest.fn();

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/lib/sesion', () => ({ useSesion: () => ({ refrescar: mockRefrescar, salir: jest.fn() }) }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() }, Link: ({ children }: { children: unknown }) => children }));

beforeEach(() => jest.clearAllMocks());

it('aceptar muestra el botón y registra la aceptación', async () => {
  jest.mocked(supabase.rpc).mockResolvedValue({ error: null } as never);
  await render(<Aceptar />);
  await fireEvent.press(screen.getByRole('button', { name: 'Acepto el reglamento y el aviso de uso de datos' }));
  await waitFor(() => expect(mockRefrescar).toHaveBeenCalled());
  expect(supabase.rpc).toHaveBeenCalledWith('aceptar_reglamento');
  expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy();
});

it('aceptar muestra el error y vuelve a habilitar el botón', async () => {
  jest.mocked(supabase.rpc).mockResolvedValue({ error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
  await render(<Aceptar />);
  await fireEvent.press(screen.getByRole('button', { name: 'Acepto el reglamento y el aviso de uso de datos' }));
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Acepto el reglamento y el aviso de uso de datos' })).toBeEnabled();
});

it('reglamento muestra los textos provisorios', async () => {
  await render(<Reglamento />);
  expect(screen.getByText('[REGLAMENTO DEL CLUB]')).toBeTruthy();
  expect(screen.getByText('[AVISO DE USO DE DATOS]')).toBeTruthy();
});
