import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Pendientes from '@/app/comision/index';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
// El resumen tiene sus propias pruebas (resumen-cobranza.test.tsx): acá solo se ve que está.
jest.mock('@/components/ResumenCobranza', () => ({ ResumenCobranza: () => require('react').createElement(require('react-native').Text, null, 'resumen del mes') }));
jest.mock('expo-router', () => ({
  useFocusEffect: (f: () => void) => require('react').useEffect(f, []),
  Link: ({ children }: { children: unknown }) => children,
}));

const rpc = jest.mocked(supabase.rpc);
const from = jest.mocked(supabase.from);

const pendientesDb = [
  { tipo: 'chico', chico_id: 'c1', chico: 'Juan Pérez', adulto_id: 'a1', adulto: 'Ana', creado_en: '2026-11-01', datos_coinciden: null },
  { tipo: 'adulto', chico_id: 'c2', chico: 'Lola Gómez', adulto_id: 'a2', adulto: 'Beto', creado_en: '2026-11-02', datos_coinciden: false },
];

function lectura(data: unknown) {
  const consulta = { eq: () => consulta, order: () => Promise.resolve({ data, error: null }) };
  return { select: () => consulta };
}

beforeEach(() => {
  jest.clearAllMocks();
  from.mockImplementation(((t: string) =>
    lectura(t === 'categorias' ? [{ id: 1, nombre: '2016' }, { id: 2, nombre: '2017' }] : [{ id: 5, nombre: 'Común', monto: 1000, activo: true }, { id: 6, nombre: 'Vieja', monto: 1, activo: false }])) as never);
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve(nombre === 'pendientes' ? { data: pendientesDb, error: null } : { data: null, error: null })) as never);
});

it('arriba van el resumen del mes y debajo lo pendiente', async () => {
  await render(<Pendientes />);
  expect(await screen.findByText('resumen del mes')).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Pendientes' })).toBeTruthy();
});

it('muestra el chico y marca al adulto cuyos datos no coinciden', async () => {
  await render(<Pendientes />);
  expect(await screen.findByText('Juan Pérez')).toBeTruthy();
  expect(screen.getByText('Lola Gómez')).toBeTruthy();
  expect(screen.getAllByText('Los datos no coinciden con el padrón')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Rechazar a Beto como adulto de Lola Gómez' })).toBeTruthy();
});

it('aprueba al chico con la categoría y el tipo elegidos, con una sola llamada', async () => {
  await render(<Pendientes />);
  await screen.findByText('Juan Pérez');
  await fireEvent.press(screen.getByRole('button', { name: 'Categoría 2017' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cuota Común' }));
  const boton = screen.getByRole('button', { name: 'Aprobar a Juan Pérez' });
  await act(async () => {
    fireEvent.press(boton);
    fireEvent.press(boton);
  });
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('aprobar_chico', { p_chico: 'c1', p_categoria: 2, p_tipo_cuota: 5 }));
  expect(rpc.mock.calls.filter(([n]) => n === 'aprobar_chico')).toHaveLength(1);
});

it('sin elegir categoría y cuota no llama', async () => {
  await render(<Pendientes />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Aprobar a Juan Pérez' }));
  expect(screen.getByText('Elegí la categoría y el tipo de cuota.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalledWith('aprobar_chico', expect.anything());
});

it('rechazar pide confirmación y recién ahí llama', async () => {
  await render(<Pendientes />);
  await screen.findByText('Lola Gómez');
  await fireEvent.press(screen.getByRole('button', { name: 'Rechazar a Beto como adulto de Lola Gómez' }));
  expect(rpc).not.toHaveBeenCalledWith('rechazar_vinculo', expect.anything());
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Rechazar a Beto como adulto de Lola Gómez' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('rechazar_vinculo', { p_adulto: 'a2', p_chico: 'c2' }));
});

it('si falla muestra el mensaje de la base', async () => {
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve(
      nombre === 'pendientes' ? { data: pendientesDb, error: null } : { data: null, error: { message: 'Ese chico no está pendiente de aprobación.', code: 'P0001' } },
    )) as never);
  await render(<Pendientes />);
  await screen.findByText('Juan Pérez');
  await fireEvent.press(screen.getByRole('button', { name: 'Categoría 2016' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cuota Común' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Aprobar a Juan Pérez' }));
  expect(await screen.findByText('Ese chico no está pendiente de aprobación.')).toBeTruthy();
});

it('después de un error conserva la categoría y el tipo elegidos', async () => {
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve(
      nombre === 'pendientes' ? { data: pendientesDb, error: null } : { data: null, error: { message: 'Esa categoría no existe.', code: 'P0001' } },
    )) as never);
  await render(<Pendientes />);
  await screen.findByText('Juan Pérez');
  await fireEvent.press(screen.getByRole('button', { name: 'Categoría 2017' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cuota Común' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Aprobar a Juan Pérez' }));
  await screen.findByText('Esa categoría no existe.');
  expect(screen.getByRole('button', { name: 'Categoría 2017' }).props.accessibilityState.selected).toBe(true);
  expect(screen.getByRole('button', { name: 'Cuota Común' }).props.accessibilityState.selected).toBe(true);
});
