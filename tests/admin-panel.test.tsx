import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import Panel from '@/app/admin/index';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/lib/sesion', () => ({ useSesion: () => ({ salir: jest.fn() }) }));
jest.mock('expo-router', () => ({ Link: ({ children }: { children: unknown }) => children }));

const rpc = jest.mocked(supabase.rpc);

const ana = { usuario_id: 'u2', nombre: 'Ana Gómez', roles: ['comision'], bloqueado: false };

function respuestas(...lista: object[]) {
  for (const r of lista) rpc.mockResolvedValueOnce(r as never);
}

async function buscar(mail = 'ana@mail.com') {
  await fireEvent.changeText(screen.getByLabelText('Mail'), mail);
  await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
}

beforeEach(() => jest.resetAllMocks());

it('busca por mail y muestra nombre, estado y roles', async () => {
  respuestas({ data: [ana], error: null });
  await render(<Panel />);
  await buscar(' ana@mail.com ');
  expect(await screen.findByText('Ana Gómez')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('buscar_usuario', { p_email: 'ana@mail.com' });
  expect(screen.getByText('Cuenta activa')).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Comisión' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Store' })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Profe' })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Administrador' })).not.toBeChecked();
  expect(screen.getByRole('link', { name: 'Ir a la comisión' })).toBeTruthy();
});

it('si no hay cuenta con ese mail lo dice', async () => {
  respuestas({ data: [], error: null });
  await render(<Panel />);
  await buscar();
  expect(await screen.findByText('No encontramos ninguna cuenta con ese mail.')).toBeTruthy();
});

it('tocar un rol llama una sola vez con los datos correctos y vuelve a buscar', async () => {
  respuestas({ data: [ana], error: null }, { data: null, error: null }, { data: [{ ...ana, roles: ['comision', 'store'] }], error: null });
  await render(<Panel />);
  await buscar();
  const store = await screen.findByRole('checkbox', { name: 'Store' });
  await act(async () => {
    fireEvent.press(store);
    fireEvent.press(store);
  });
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Store' })).toBeChecked());
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(rpc).toHaveBeenNthCalledWith(2, 'asignar_rol', { p_usuario: 'u2', p_rol: 'store' });
  expect(rpc).toHaveBeenNthCalledWith(3, 'buscar_usuario', { p_email: 'ana@mail.com' });
});

it('quitar un rol usa quitar_rol y muestra el error de la base', async () => {
  respuestas({ data: [ana], error: null }, { data: null, error: { code: 'P0001', message: 'Para hacer esto tenés que entrar con la verificación en dos pasos.' } });
  await render(<Panel />);
  await buscar();
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Comisión' }));
  expect(await screen.findByText('Para hacer esto tenés que entrar con la verificación en dos pasos.')).toBeTruthy();
  expect(within(screen.getByTestId('resultado')).getByText('Para hacer esto tenés que entrar con la verificación en dos pasos.')).toBeTruthy();
  expect(rpc).toHaveBeenLastCalledWith('quitar_rol', { p_usuario: 'u2', p_rol: 'comision' });
});

it('bloquear pide confirmación antes de llamar', async () => {
  respuestas({ data: [ana], error: null }, { data: null, error: null }, { data: [{ ...ana, bloqueado: true }], error: null });
  await render(<Panel />);
  await buscar();
  await fireEvent.press(await screen.findByRole('button', { name: 'Bloquear cuenta' }));
  expect(screen.getByText('¿Bloquear la cuenta de Ana Gómez?')).toBeTruthy();
  expect(rpc).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByText('¿Bloquear la cuenta de Ana Gómez?')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Bloquear cuenta' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('Cuenta bloqueada')).toBeTruthy();
  expect(rpc).toHaveBeenNthCalledWith(2, 'bloquear_usuario', { p_usuario: 'u2', p_bloqueado: true });
  expect(screen.getByRole('button', { name: 'Desbloquear cuenta' })).toBeTruthy();
});

it('una búsqueda que falla no deja en pantalla a la persona anterior', async () => {
  respuestas({ data: [ana], error: null }, { data: null, error: { message: 'red' } });
  await render(<Panel />);
  await buscar();
  expect(await screen.findByText('Ana Gómez')).toBeTruthy();
  await buscar('otra@mail.com');
  expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
  expect(screen.queryByText('Ana Gómez')).toBeNull();
});

it('mientras se guarda un cambio, Cancelar y las casillas quedan deshabilitados', async () => {
  respuestas({ data: [ana], error: null });
  rpc.mockReturnValueOnce(new Promise(() => {}) as never);
  await render(<Panel />);
  await buscar();
  await fireEvent.press(await screen.findByRole('button', { name: 'Bloquear cuenta' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar' }));
  expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  for (const nombre of ['Comisión', 'Store', 'Profe', 'Administrador']) {
    expect(screen.getByRole('checkbox', { name: nombre })).toBeDisabled();
  }
});
