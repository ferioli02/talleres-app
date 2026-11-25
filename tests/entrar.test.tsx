import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Entrar from '@/app/(entrar)/entrar';
import { supabase } from '@/lib/supabase';

const mockRefrescar = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: jest.fn(), resetPasswordForEmail: jest.fn() } },
}));
jest.mock('@/lib/sesion', () => ({ useSesion: () => ({ refrescar: mockRefrescar }) }));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
}));

const auth = jest.mocked(supabase.auth);

beforeEach(() => jest.clearAllMocks());

it('muestra mail, contraseña y los botones, sin Google', async () => {
  await render(<Entrar />);
  expect(screen.getByLabelText('Mail')).toBeTruthy();
  expect(screen.getByLabelText('Contraseña')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy();
  expect(screen.getByText('¿Olvidaste tu contraseña?')).toBeTruthy();
  expect(screen.queryByText(/Google/)).toBeNull();
});

it('entra con el mail y la contraseña escritos', async () => {
  auth.signInWithPassword.mockResolvedValue({ error: null } as never);
  await render(<Entrar />);
  await fireEvent.changeText(screen.getByLabelText('Mail'), 'ana@test.com');
  await fireEvent.changeText(screen.getByLabelText('Contraseña'), 'secreta123');
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  await waitFor(() => expect(mockRefrescar).toHaveBeenCalled());
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ana@test.com', password: 'secreta123' });
});

it('si falla muestra el error en castellano y conserva lo escrito', async () => {
  auth.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } } as never);
  await render(<Entrar />);
  await fireEvent.changeText(screen.getByLabelText('Mail'), 'ana@test.com');
  await fireEvent.changeText(screen.getByLabelText('Contraseña'), 'mala');
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  expect(await screen.findByText('El mail o la contraseña no son correctos.')).toBeTruthy();
  expect(screen.getByLabelText('Mail').props.value).toBe('ana@test.com');
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
});

it('"¿Olvidaste tu contraseña?" pide el enlace al mail escrito', async () => {
  auth.resetPasswordForEmail.mockResolvedValue({ error: null } as never);
  await render(<Entrar />);
  await fireEvent.changeText(screen.getByLabelText('Mail'), 'ana@test.com');
  await fireEvent.press(screen.getByText('¿Olvidaste tu contraseña?'));
  expect(await screen.findByText('Te mandamos un mail para cambiar la contraseña.')).toBeTruthy();
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('ana@test.com');
});

it('"¿Olvidaste tu contraseña?" manda un solo pedido aunque se toque dos veces', async () => {
  let terminar!: () => void;
  auth.resetPasswordForEmail.mockReturnValue(new Promise((res) => (terminar = () => res({ error: null }))) as never);
  await render(<Entrar />);
  await fireEvent.changeText(screen.getByLabelText('Mail'), 'ana@test.com');
  const enlace = screen.getByText('¿Olvidaste tu contraseña?');
  await act(async () => {
    fireEvent.press(enlace);
    fireEvent.press(enlace);
  });
  expect(auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
  await act(async () => terminar());
});
