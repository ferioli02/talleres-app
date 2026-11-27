import { act, fireEvent, render, screen } from '@testing-library/react-native';

import Inicio from '@/app/familia/index';
import { supabase } from '@/lib/supabase';

const mockSalir = jest.fn();
let mockNombre = 'Ana';
let mockFoco = () => {};

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/lib/sesion', () => ({ useSesion: () => ({ nombre: mockNombre, salir: mockSalir }) }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (f: () => void) => {
    mockFoco = f;
    require('react').useEffect(f, []);
  },
}));

const rpc = jest.mocked(supabase.rpc);
const fila = (o: object) => ({ chico_id: 'x', nombre: 'N', apellido: 'A', categoria: '2016', numero_socio: 1, estado_chico: 'activo', estado_vinculo: 'aprobado', monto_cuota: null, ...o });

beforeEach(() => {
  jest.clearAllMocks();
  mockNombre = 'Ana';
});

it('sin chicos avisa y ofrece agregar', async () => {
  rpc.mockResolvedValue({ data: [], error: null } as never);
  await render(<Inicio />);
  expect(await screen.findByText('Todavía no cargaste a ningún chico.')).toBeTruthy();
  expect(screen.getByText('Hola, Ana')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Agregar chico' })).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('mis_chicos');
});

it('con un aprobado y un pendiente sin nombre: un carnet y dos filas', async () => {
  rpc.mockResolvedValue({
    data: [
      { chico_id: 'a', nombre: 'Juan', apellido: 'Pérez', categoria: '2016', numero_socio: 7, estado_chico: 'activo', estado_vinculo: 'aprobado', monto_cuota: 12345 },
      { chico_id: 'b', nombre: null, apellido: null, categoria: null, numero_socio: null, estado_chico: null, estado_vinculo: 'pendiente', monto_cuota: null },
    ],
    error: null,
  } as never);
  await render(<Inicio />);
  expect(await screen.findAllByText('Juan Pérez')).toHaveLength(2);
  expect(screen.getAllByText('Socio')).toHaveLength(1);
  expect(screen.getAllByText('Categoría 2016').length).toBeGreaterThan(0);
  expect(screen.getByText('$ 12.345,00')).toBeTruthy();
  expect(screen.getByText('Chico pendiente de revisión')).toBeTruthy();
  expect(screen.getByText('Pendiente de aprobación')).toBeTruthy();
  expect(screen.getByText('Tus chicos')).toBeTruthy();
});

it('si falla muestra el error y reintenta', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as never);
  await render(<Inicio />);
  expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
  rpc.mockResolvedValueOnce({ data: [], error: null } as never);
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Todavía no cargaste a ningún chico.')).toBeTruthy();
});

it('respeta el orden que devuelve la base, sin monto si no hay y sin categoría vacía', async () => {
  rpc.mockResolvedValue({
    data: [fila({ chico_id: '1', nombre: 'Zoe', apellido: 'Zeta', categoria: null }), fila({ chico_id: '2', nombre: 'Abel', apellido: 'Alva' })],
    error: null,
  } as never);
  await render(<Inicio />);
  const filas = await screen.findAllByText(/^(Zoe Zeta|Abel Alva)$/);
  expect(filas.map((f) => f.props.children)).toEqual(['Zoe Zeta', 'Abel Alva', 'Zoe Zeta', 'Abel Alva']);
  expect(screen.queryByText(/\$/)).toBeNull();
  expect(screen.queryByText(/null/)).toBeNull();
  expect(screen.getAllByText('Categoría 2016')).toHaveLength(2);
});

it('un chico de baja no tiene carnet y dice "Dado de baja"', async () => {
  rpc.mockResolvedValue({ data: [fila({ nombre: 'Beto', apellido: 'Baja', estado_chico: 'baja' })], error: null } as never);
  await render(<Inicio />);
  expect(await screen.findByText('Dado de baja')).toBeTruthy();
  expect(screen.queryByText('Socio')).toBeNull();
});

it('si el nombre es un mail saluda solo con Hola', async () => {
  mockNombre = 'ana@test.com';
  rpc.mockResolvedValue({ data: [], error: null } as never);
  await render(<Inicio />);
  expect(await screen.findByText('Hola')).toBeTruthy();
  expect(screen.queryByText(/@/)).toBeNull();
});

it('si una respuesta vieja llega después de la nueva, se queda con la nueva', async () => {
  let resolverVieja: (v: unknown) => void = () => {};
  rpc.mockReturnValueOnce(new Promise((r) => (resolverVieja = r)) as never);
  await render(<Inicio />);
  rpc.mockResolvedValueOnce({ data: [], error: null } as never);
  await act(async () => mockFoco());
  await act(async () => resolverVieja({ data: [fila({ nombre: 'Viejo' })], error: null }));
  expect(screen.getByText('Todavía no cargaste a ningún chico.')).toBeTruthy();
  expect(screen.queryByText('Viejo A')).toBeNull();
});
