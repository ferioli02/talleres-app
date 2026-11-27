import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Detalle from '@/app/comision/chico/[id]';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'c1' }),
  useFocusEffect: (f: () => void) => require('react').useEffect(f, []),
  Link: ({ children }: { children: unknown }) => children,
}));

const rpc = jest.mocked(supabase.rpc);

const chico = {
  id: 'c1', nombre: 'Juan', apellido: 'Pérez', numero_socio: 7, estado: 'activo', tipo_cuota_id: 5,
  categorias: { nombre: '2016' }, tipos_cuota: { nombre: 'Común', monto: 12345 },
};
const vinculos = [
  { adulto_id: 'a1', es_responsable: true, estado: 'aprobado', datos_coinciden: true },
  { adulto_id: 'a2', es_responsable: false, estado: 'aprobado', datos_coinciden: true },
];
const perfiles = [{ id: 'a1', nombre: 'Ana' }, { id: 'a2', nombre: 'Beto' }];

beforeEach(() => {
  jest.clearAllMocks();
  const tablas: Record<string, unknown> = { vinculos, perfiles, tipos_cuota: [{ id: 5, nombre: 'Común' }, { id: 6, nombre: 'Hermanos' }] };
  jest.mocked(supabase.from).mockImplementation(((t: string) => {
    const r = { data: t === 'chicos' ? chico : tablas[t], error: null };
    const consulta: Record<string, unknown> = { then: (f: (x: unknown) => unknown) => Promise.resolve(r).then(f) };
    for (const m of ['eq', 'in', 'order', 'maybeSingle']) consulta[m] = () => consulta;
    return { select: () => consulta };
  }) as never);
  rpc.mockImplementation(((f: string) =>
    f === 'detalle_chico'
      ? { maybeSingle: () => Promise.resolve({ data: { dni: '**.***.456', fecha_nacimiento: '2016-03-05' }, error: null }) }
      : Promise.resolve({ data: null, error: null })) as never);
});

const acciones = () => rpc.mock.calls.filter(([f]) => f !== 'detalle_chico');

it('muestra el DNI tapado y la fecha que trae detalle_chico', async () => {
  await render(<Detalle />);
  expect(await screen.findByText('**.***.456')).toBeTruthy();
  expect(screen.getByText('05/03/2016')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('detalle_chico', { p_chico: 'c1' });
});

it('muestra los adultos con el responsable marcado', async () => {
  await render(<Detalle />);
  expect(await screen.findByText('Juan Pérez')).toBeTruthy();
  expect(screen.getByText('Responsable. Aprobado')).toBeTruthy();
  expect(screen.getByText('Aprobado')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Hacer responsable a Beto' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Hacer responsable a Ana' })).toBeNull();
});

it('dar de baja pide confirmación y llama una sola vez', async () => {
  await render(<Detalle />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Dar de baja a Juan Pérez' }));
  expect(acciones()).toEqual([]);
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Dar de baja a Juan Pérez' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('dar_de_baja', { p_chico: 'c1' }));
  expect(acciones()).toHaveLength(1);
});

it('cambiar el tipo sin elegir otro avisa', async () => {
  await render(<Detalle />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Cambiar tipo de cuota' }));
  expect(screen.getByText('Elegí un tipo de cuota.')).toBeTruthy();
  expect(acciones()).toEqual([]);
});
