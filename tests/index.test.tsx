import { fireEvent, render, screen } from '@testing-library/react-native';

import Index from '@/app/index';
import { useSesion } from '@/lib/sesion';

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require('react-native');
    return <Text>{`va a ${href}`}</Text>;
  },
}));
jest.mock('@/lib/sesion', () => ({ useSesion: jest.fn() }));

type Datos = { usuarioId: string | null; aceptoReglamento: boolean; roles: string[]; cargando: boolean; error: string | null };
const refrescar = jest.fn();

function conSesion(datos: Partial<Datos>) {
  const base: Datos = { cargando: false, usuarioId: 'u', aceptoReglamento: true, roles: [], error: null };
  jest.mocked(useSesion).mockReturnValue({ ...base, ...datos, refrescar } as never);
}

it('sin sesión va a entrar', async () => {
  conSesion({ usuarioId: null });
  await render(<Index />);
  expect(screen.getByText('va a /(entrar)/entrar')).toBeTruthy();
});

it('sin aceptar el reglamento va a aceptar', async () => {
  conSesion({ aceptoReglamento: false });
  await render(<Index />);
  expect(screen.getByText('va a /(entrar)/aceptar')).toBeTruthy();
});

it('con sesión va al inicio de su rol', async () => {
  conSesion({ roles: ['comision'] });
  await render(<Index />);
  expect(screen.getByText('va a /(comision)')).toBeTruthy();
});

it('mientras carga no redirige', async () => {
  conSesion({ cargando: true });
  await render(<Index />);
  expect(screen.queryByText(/va a/)).toBeNull();
});

it('si no se pudieron cargar los datos avisa y deja reintentar', async () => {
  conSesion({ usuarioId: null, error: 'No pudimos cargar tus datos. Probá de nuevo.' });
  await render(<Index />);
  expect(screen.getByText('No pudimos cargar tus datos. Probá de nuevo.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(refrescar).toHaveBeenCalled();
});
