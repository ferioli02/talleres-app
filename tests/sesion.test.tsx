import { act, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { SesionProvider, useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

type Resultado = { data: unknown; error: { message: string } | null };

let avisar: (evento: string, sesion: { user: { id: string } } | null) => void;
let perfil: () => Promise<Resultado>;
let roles: () => Promise<Resultado>;

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: jest.fn(), getSession: jest.fn(), signOut: jest.fn() },
    from: jest.fn(),
  },
}));

const ok = (data: unknown) => () => Promise.resolve({ data, error: null });

beforeEach(() => {
  jest.mocked(supabase.auth.onAuthStateChange).mockImplementation(((cb: typeof avisar) => {
    avisar = cb;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  }) as never);
  jest.mocked(supabase.auth.signOut).mockResolvedValue({ error: null } as never);
  jest.mocked(supabase.from).mockImplementation(((tabla: string) => ({
    select: () => ({
      eq: () => (tabla === 'perfiles' ? { maybeSingle: () => perfil() } : roles()),
    }),
  })) as never);
  perfil = ok({ nombre: 'Ana', acepto_reglamento_en: '2026-11-25' });
  roles = ok([{ rol: 'comision' }]);
});

function Estado() {
  const s = useSesion();
  return (
    <>
      <Text>{`cargando=${s.cargando} usuario=${s.usuarioId} roles=${s.roles.join(',')} error=${s.error}`}</Text>
      <Pressable accessibilityRole="button" onPress={s.salir}>
        <Text>salir</Text>
      </Pressable>
    </>
  );
}

const entrar = () => act(async () => avisar('INITIAL_SESSION', { user: { id: 'u1' } }));
const esperar = (texto: string) => waitFor(() => expect(screen.getByText(new RegExp(texto))).toBeTruthy());

it('al iniciar carga los roles y el perfil del usuario', async () => {
  await render(<SesionProvider><Estado /></SesionProvider>);
  expect(screen.getByText(/cargando=true/)).toBeTruthy();
  await entrar();
  await esperar('cargando=false usuario=u1 roles=comision error=null');
});

it('al cerrar sesión se borran los datos', async () => {
  await render(<SesionProvider><Estado /></SesionProvider>);
  await entrar();
  await esperar('usuario=u1');
  await act(async () => avisar('SIGNED_OUT', null));
  await esperar('usuario=null roles= error=null');
});

it('una lectura lenta que empezó antes de cerrar sesión no devuelve al usuario', async () => {
  let terminar!: () => void;
  perfil = () => new Promise((res) => (terminar = () => res({ data: { nombre: 'Ana', acepto_reglamento_en: null }, error: null })));
  await render(<SesionProvider><Estado /></SesionProvider>);
  await entrar();
  await waitFor(() => expect(terminar).toBeDefined());
  await act(async () => avisar('SIGNED_OUT', null));
  await esperar('cargando=false usuario=null');
  await act(async () => terminar());
  expect(screen.getByText(/usuario=null/)).toBeTruthy();
});

it('si la lectura falla guarda el error y deja de cargar', async () => {
  roles = () => Promise.resolve({ data: null, error: { message: 'boom' } });
  await render(<SesionProvider><Estado /></SesionProvider>);
  await entrar();
  await esperar('cargando=false usuario=null roles= error=No pudimos cargar tus datos');
});
