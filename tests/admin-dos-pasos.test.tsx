import { fireEvent, render, screen } from '@testing-library/react-native';

import Layout from '@/app/admin/_layout';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: jest.fn(),
        listFactors: jest.fn(),
        enroll: jest.fn(),
        unenroll: jest.fn(),
        challengeAndVerify: jest.fn(),
      },
    },
  },
}));
jest.mock('@/lib/sesion', () => ({ useSesion: jest.fn() }));
jest.mock('expo-router', () => ({
  Stack: () => {
    const { Text } = require('react-native');
    return <Text>panel</Text>;
  },
  Redirect: () => null,
  Link: ({ children }: { children: unknown }) => children,
}));

const mfa = jest.mocked(supabase.auth.mfa);
const salir = jest.fn();

const verificado = { id: 'f1', factor_type: 'totp', status: 'verified' };
const abandonado = { id: 'f0', factor_type: 'totp', status: 'unverified' };

function nivel(currentLevel: string) {
  mfa.getAuthenticatorAssuranceLevel.mockResolvedValueOnce({ data: { currentLevel }, error: null } as never);
}

function factores(all: object[]) {
  mfa.listFactors.mockResolvedValue({ data: { all, totp: all.filter((f: any) => f.status === 'verified') }, error: null } as never);
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useSesion).mockReturnValue({ cargando: false, usuarioId: 'u', aceptoReglamento: true, roles: ['admin'], salir } as never);
});

it('con aal2 muestra el panel', async () => {
  nivel('aal2');
  await render(<Layout />);
  expect(await screen.findByText('panel')).toBeTruthy();
  expect(mfa.listFactors).not.toHaveBeenCalled();
});

it('con aal1 y un factor verificado pide el código, no el panel', async () => {
  nivel('aal1');
  factores([verificado]);
  await render(<Layout />);
  expect(await screen.findByText('Escribí el código de 6 números de tu app')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy();
  expect(screen.queryByText('panel')).toBeNull();
  expect(mfa.enroll).not.toHaveBeenCalled();
});

it('sin factor muestra la activación con el QR y el código, y borra los que quedaron a medias', async () => {
  nivel('aal1');
  factores([abandonado]);
  mfa.unenroll.mockResolvedValue({ data: { id: 'f0' }, error: null } as never);
  mfa.enroll.mockResolvedValue({
    data: { id: 'f2', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCDEFGH12', uri: 'otpauth://x' } },
    error: null,
  } as never);
  await render(<Layout />);
  expect(await screen.findByText('Activá la verificación en dos pasos')).toBeTruthy();
  expect(screen.getByLabelText('Código QR para escanear').props.source).toEqual([
    expect.objectContaining({ uri: 'data:image/svg+xml;utf-8,%3Csvg%2F%3E' }),
  ]);
  expect(screen.getByText('Si no podés escanear, cargá este código: ABCD EFGH 12')).toBeTruthy();
  expect(screen.getByText('Si ya lo escaneaste antes, borrá esa entrada de la app y escaneá este código.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Activar' })).toBeTruthy();
  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f0' });
  expect(mfa.enroll).toHaveBeenCalledWith(expect.objectContaining({ factorType: 'totp' }));
  expect(mfa.unenroll.mock.invocationCallOrder[0]).toBeLessThan(mfa.enroll.mock.invocationCallOrder[0]);
});

it('con el código correcto muestra el panel; deja solo números y hasta 6', async () => {
  nivel('aal1');
  factores([verificado]);
  mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null } as never);
  await render(<Layout />);
  const campo = await screen.findByLabelText('Código');
  await fireEvent.changeText(campo, '12 34-5678');
  expect(screen.getByLabelText('Código').props.value).toBe('123456');
  nivel('aal2');
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  expect(await screen.findByText('panel')).toBeTruthy();
  expect(mfa.challengeAndVerify).toHaveBeenCalledTimes(1);
  expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
});

it('con un código incorrecto lo dice y deja probar de nuevo', async () => {
  nivel('aal1');
  factores([verificado]);
  mfa.challengeAndVerify.mockResolvedValue({ data: null, error: { code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' } } as never);
  await render(<Layout />);
  await fireEvent.changeText(await screen.findByLabelText('Código'), '000000');
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  expect(await screen.findByText('El código no es correcto. Probá de nuevo.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
  expect(screen.queryByText('panel')).toBeNull();
});

it('si entra otra persona vuelve a revisar la verificación', async () => {
  nivel('aal2');
  await render(<Layout />);
  expect(await screen.findByText('panel')).toBeTruthy();
  jest.mocked(useSesion).mockReturnValue({ cargando: false, usuarioId: 'otra', aceptoReglamento: true, roles: ['admin'], salir } as never);
  nivel('aal1');
  factores([verificado]);
  await screen.rerender(<Layout />);
  expect(await screen.findByText('Escribí el código de 6 números de tu app')).toBeTruthy();
  expect(screen.queryByText('panel')).toBeNull();
  expect(mfa.getAuthenticatorAssuranceLevel).toHaveBeenCalledTimes(2);
});
