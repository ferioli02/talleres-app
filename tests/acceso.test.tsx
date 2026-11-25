import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Acceso } from '@/components/Acceso';
import { useSesion } from '@/lib/sesion';

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require('react-native');
    return <Text>{`va a ${href}`}</Text>;
  },
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/lib/sesion', () => ({ useSesion: jest.fn() }));

type Datos = { usuarioId: string | null; aceptoReglamento: boolean; roles: string[]; cargando: boolean };

function conSesion(datos: Partial<Datos>) {
  const base: Datos = { cargando: false, usuarioId: 'u', aceptoReglamento: true, roles: [] };
  jest.mocked(useSesion).mockReturnValue({ ...base, ...datos } as never);
}

const contenido = <Text>contenido</Text>;

it('sin sesión va a entrar', async () => {
  conSesion({ usuarioId: null });
  await render(<Acceso>{contenido}</Acceso>);
  expect(screen.getByText('va a /(entrar)/entrar')).toBeTruthy();
  expect(screen.queryByText('contenido')).toBeNull();
});

it('sin aceptar el reglamento va a aceptar', async () => {
  conSesion({ aceptoReglamento: false });
  await render(<Acceso>{contenido}</Acceso>);
  expect(screen.getByText('va a /(entrar)/aceptar')).toBeTruthy();
});

it('una familia en una pantalla de admin ve que no tiene permiso', async () => {
  conSesion({ roles: [] });
  await render(<Acceso roles={['admin']}>{contenido}</Acceso>);
  expect(screen.getByText('No tenés permiso para ver esto.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Volver al inicio' })).toBeTruthy();
  expect(screen.queryByText('contenido')).toBeNull();
});

it('el rol pedido (o admin si la pantalla lo admite) ve el contenido', async () => {
  conSesion({ roles: ['comision'] });
  await render(<Acceso roles={['comision', 'admin']}>{contenido}</Acceso>);
  expect(screen.getByText('contenido')).toBeTruthy();
});

it('mientras carga no muestra nada', async () => {
  conSesion({ cargando: true });
  await render(<Acceso>{contenido}</Acceso>);
  expect(screen.queryByText('contenido')).toBeNull();
  expect(screen.queryByText(/va a/)).toBeNull();
});
