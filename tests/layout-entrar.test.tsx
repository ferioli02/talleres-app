import { render, screen } from '@testing-library/react-native';

import EntrarLayout from '@/app/(entrar)/_layout';
import { useSesion } from '@/lib/sesion';

let mockSegmento = 'entrar';

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require('react-native');
    return <Text>{`va a ${href}`}</Text>;
  },
  Stack: () => {
    const { Text } = require('react-native');
    return <Text>pantalla</Text>;
  },
  useSegments: () => ['(entrar)', mockSegmento],
}));
jest.mock('@/lib/sesion', () => ({ useSesion: jest.fn() }));

function conSesion(usuarioId: string | null, aceptoReglamento: boolean) {
  jest.mocked(useSesion).mockReturnValue({ cargando: false, usuarioId, aceptoReglamento } as never);
}

it('sin sesión deja ver entrar y registro, pero no aceptar', async () => {
  conSesion(null, false);
  mockSegmento = 'registro';
  await render(<EntrarLayout />);
  expect(screen.getByText('pantalla')).toBeTruthy();
  mockSegmento = 'aceptar';
  await render(<EntrarLayout />);
  expect(screen.getByText('va a /(entrar)/entrar')).toBeTruthy();
});

it('con sesión sin reglamento solo deja aceptar y reglamento', async () => {
  conSesion('u', false);
  mockSegmento = 'entrar';
  await render(<EntrarLayout />);
  expect(screen.getByText('va a /(entrar)/aceptar')).toBeTruthy();
});

it('con sesión y reglamento aceptado manda al inicio', async () => {
  conSesion('u', true);
  mockSegmento = 'entrar';
  await render(<EntrarLayout />);
  expect(screen.getByText('va a /')).toBeTruthy();
});
