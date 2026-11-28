import { render, screen } from '@testing-library/react-native';

import Layout from '@/app/store/_layout';
import { useSesion } from '@/lib/sesion';

jest.mock('expo-router', () => ({
  Redirect: () => null,
  Link: ({ children }: { children: unknown }) => children,
  Slot: () => require('react').createElement(require('react-native').Text, null, 'contenido'),
  usePathname: () => '/store/socio/abc',
}));
jest.mock('@/lib/sesion', () => ({ useSesion: jest.fn() }));
jest.mock('@/components/DosPasos', () => ({
  DosPasos: ({ children }: { children: unknown }) => {
    const { Text } = require('react-native');
    return (
      <>
        <Text>pide dos pasos</Text>
        {children}
      </>
    );
  },
}));

const sesion = (roles: string[]) =>
  jest.mocked(useSesion).mockReturnValue({ cargando: false, usuarioId: 'u', aceptoReglamento: true, roles, salir: jest.fn() } as never);

it('sin rol de store ve que no tiene permiso', async () => {
  sesion(['profe']);
  await render(<Layout />);
  expect(screen.getByText('No tenés permiso para ver esto.')).toBeTruthy();
  expect(screen.queryByText('contenido')).toBeNull();
});

it('la comisión sin rol de store tampoco entra', async () => {
  sesion(['comision']);
  await render(<Layout />);
  expect(screen.queryByText('contenido')).toBeNull();
});

it('el store entra normal, sin pedir dos pasos, y ve su menú', async () => {
  sesion(['store']);
  await render(<Layout />);
  expect(screen.queryByText('pide dos pasos')).toBeNull();
  expect(screen.getByText('contenido')).toBeTruthy();
  for (const t of ['Cuotas', 'Pagos', 'Cerrar sesión']) expect(screen.getByText(t)).toBeTruthy();
  expect(screen.queryByText('Padrón')).toBeNull();
  expect(screen.getByRole('link', { name: 'Cuotas' }).props.accessibilityState.selected).toBe(true);
});
