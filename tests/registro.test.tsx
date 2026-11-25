import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Registro from '@/app/(entrar)/registro';
import { supabase } from '@/lib/supabase';

const mockRefrescar = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signUp: jest.fn() }, rpc: jest.fn() },
}));
jest.mock('@/lib/sesion', () => ({ useSesion: () => ({ refrescar: mockRefrescar }) }));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
}));

const CASILLA = 'Acepto el reglamento del club y el aviso de uso de datos';

async function completar(clave = 'secreta123', acepta = true, nombre = 'Ana Gómez') {
  await fireEvent.changeText(screen.getByLabelText('Nombre y apellido'), nombre);
  await fireEvent.changeText(screen.getByLabelText('Mail'), 'ana@test.com');
  await fireEvent.changeText(screen.getByLabelText('Contraseña'), clave);
  if (acepta) await fireEvent.press(screen.getByRole('checkbox', { name: CASILLA }));
  await fireEvent.press(screen.getByRole('button', { name: 'Crear cuenta' }));
}

beforeEach(() => jest.clearAllMocks());

it('muestra los campos, la casilla y el botón', async () => {
  await render(<Registro />);
  expect(screen.getByLabelText('Nombre y apellido')).toBeTruthy();
  expect(screen.getByLabelText('Mail')).toBeTruthy();
  expect(screen.getByLabelText('Contraseña')).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: CASILLA })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeTruthy();
});

it('sin aceptar el reglamento no crea la cuenta', async () => {
  await render(<Registro />);
  await completar('secreta123', false);
  expect(await screen.findByText('Tenés que aceptar el reglamento y el aviso de uso de datos.')).toBeTruthy();
  expect(supabase.auth.signUp).not.toHaveBeenCalled();
});

it('con una contraseña de menos de 8 caracteres no crea la cuenta', async () => {
  await render(<Registro />);
  await completar('corta');
  expect(await screen.findByText('La contraseña tiene que tener al menos 8 caracteres.')).toBeTruthy();
  expect(supabase.auth.signUp).not.toHaveBeenCalled();
});

it('sin nombre no crea la cuenta', async () => {
  await render(<Registro />);
  await completar('secreta123', true, '   ');
  expect(await screen.findByText('Escribí tu nombre.')).toBeTruthy();
  expect(supabase.auth.signUp).not.toHaveBeenCalled();
});

it('crea la cuenta con el nombre y acepta el reglamento', async () => {
  jest.mocked(supabase.auth.signUp).mockResolvedValue({ data: { session: {} }, error: null } as never);
  jest.mocked(supabase.rpc).mockResolvedValue({ error: null } as never);
  await render(<Registro />);
  await completar();
  await waitFor(() => expect(mockRefrescar).toHaveBeenCalled());
  expect(supabase.auth.signUp).toHaveBeenCalledWith({
    email: 'ana@test.com',
    password: 'secreta123',
    options: { data: { nombre: 'Ana Gómez' } },
  });
  expect(supabase.rpc).toHaveBeenCalledWith('aceptar_reglamento');
});

it('si el proyecto pide confirmar el mail, lo avisa', async () => {
  jest.mocked(supabase.auth.signUp).mockResolvedValue({ data: { session: null }, error: null } as never);
  await render(<Registro />);
  await completar();
  expect(await screen.findByText('Te mandamos un mail para confirmar tu cuenta.')).toBeTruthy();
  expect(supabase.rpc).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Mail')).toBeNull();
});
