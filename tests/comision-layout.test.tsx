import { render, screen } from '@testing-library/react-native';

import Layout from '@/app/comision/_layout';
import { useSesion } from '@/lib/sesion';

let mockRuta = '/comision/chico/abc';
jest.mock('expo-router', () => ({
  Redirect: () => null,
  Link: ({ children }: { children: unknown }) => children,
  Slot: () => require('react').createElement(require('react-native').Text, null, 'contenido'),
  usePathname: () => mockRuta,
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

it('una familia que escribe la URL ve que no tiene permiso', async () => {
  sesion([]);
  await render(<Layout />);
  expect(screen.getByText('No tenés permiso para ver esto.')).toBeTruthy();
  expect(screen.queryByText('contenido')).toBeNull();
});

it('la comisión ve el menú y la pantalla', async () => {
  sesion(['comision']);
  await render(<Layout />);
  expect(screen.getByText('contenido')).toBeTruthy();
  for (const t of ['Pendientes', 'Padrón', 'Cuotas', 'Pagos', 'Reportes', 'Reglamento', 'Actividad', 'Cerrar sesión']) expect(screen.getByText(t)).toBeTruthy();
});

it('el detalle de un chico deja marcado el Padrón', async () => {
  sesion(['comision']);
  await render(<Layout />);
  expect(screen.getByRole('link', { name: 'Padrón' }).props.accessibilityState.selected).toBe(true);
  expect(screen.getByRole('link', { name: 'Pendientes' }).props.accessibilityState.selected).toBe(false);
});

it('importar deja marcado el Padrón', async () => {
  mockRuta = '/comision/importar';
  sesion(['comision']);
  await render(<Layout />);
  mockRuta = '/comision/chico/abc';
  expect(screen.getByRole('link', { name: 'Padrón' }).props.accessibilityState.selected).toBe(true);
});

it('el estilo del Pressable bajo Link no es un arreglo (en la web rompe la página)', async () => {
  sesion(['comision']);
  await render(<Layout />);
  for (const nombre of ['Pendientes', 'Padrón', 'Cuotas', 'Pagos', 'Reportes', 'Reglamento', 'Actividad']) {
    expect(Array.isArray(screen.getByRole('link', { name: nombre }).props.style)).toBe(false);
  }
});

it('un admin sin rol de comisión pasa por la verificación en dos pasos y ve el enlace a Administración', async () => {
  sesion(['admin']);
  await render(<Layout />);
  expect(screen.getByText('pide dos pasos')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Administración' })).toBeTruthy();
});

it('la comisión común también pasa por dos pasos, pero no ve Administración', async () => {
  sesion(['comision']);
  await render(<Layout />);
  expect(screen.getByText('pide dos pasos')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Administración' })).toBeNull();
});
