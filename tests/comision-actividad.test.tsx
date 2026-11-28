import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Actividad from '@/app/comision/actividad';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, [f]) }));

const rpc = jest.mocked(supabase.rpc);

const registros = [
  { id: 3, fecha: '2026-11-28T02:30:00Z', persona: 'store@club.com', tipo: 'cobro_efectivo', detalle: { conceptos: ['Cuota marzo 2027'], total: 15000, chico: 'Pérez, Juan' } },
  { id: 2, fecha: '2026-11-27T15:00:00Z', persona: 'Sistema', tipo: 'mes_habilitado', detalle: { periodo: '2027-03-01', cargos_creados: 40 } },
  { id: 1, fecha: '2026-11-26T15:00:00Z', persona: 'ana@club.com', tipo: 'deuda_perdonada', detalle: { cargos: [1], total: 500, motivo: '<script>alert(1)</script>' } },
];
const personas = [{ id: 'u1', persona: 'ana@club.com' }, { id: 'u2', persona: 'store@club.com' }];
const tipos = [{ tipo: 'cobro_efectivo' }, { tipo: 'mes_habilitado' }, { tipo: 'deuda_perdonada' }];

const sin = { p_persona: null, p_tipo: null, p_desde: null, p_hasta: null, p_limite: 200 };
const ultima = () => [...rpc.mock.calls].reverse().find(([n]) => n === 'ver_actividad');

beforeEach(() => {
  jest.clearAllMocks();
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve({ data: nombre === 'ver_actividad' ? registros : nombre === 'personas_actividad' ? personas : tipos, error: null })) as never);
});

it('al entrar trae lo último y muestra una línea legible por tipo', async () => {
  await render(<Actividad />);
  expect(await screen.findByText('Cobró Cuota marzo 2027 de Pérez, Juan · $ 15.000,00')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('ver_actividad', sin);
  expect(screen.getAllByText('store@club.com')).toHaveLength(2); // en el filtro y en la fila
  expect(screen.getByText('27/11/2026 23:30')).toBeTruthy();
  expect(screen.getByText('Habilitó marzo 2027 · 40 cargos')).toBeTruthy();
  expect(screen.getByText('Sistema')).toBeTruthy();
});

it('un texto con HTML se muestra como texto', async () => {
  await render(<Actividad />);
  expect(await screen.findByText('Perdonó 1 cargo · $ 500,00. Motivo: <script>alert(1)</script>')).toBeTruthy();
});

it('no ofrece nada para borrar ni editar', async () => {
  await render(<Actividad />);
  await screen.findByText('Habilitó marzo 2027 · 40 cargos');
  expect(screen.queryByRole('button', { name: /borrar|eliminar|editar|quitar/i })).toBeNull();
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel ?? '').join(' ')).not.toMatch(/borrar|eliminar|editar/i);
});

it('filtra por persona y por tipo', async () => {
  await render(<Actividad />);
  await screen.findByText('Habilitó marzo 2027 · 40 cargos');
  await fireEvent.press(await screen.findByRole('button', { name: 'Persona ana@club.com' }));
  await waitFor(() => expect(ultima()?.[1]).toEqual({ ...sin, p_persona: 'u1' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Tipo Meses habilitados' }));
  await waitFor(() => expect(ultima()?.[1]).toEqual({ ...sin, p_persona: 'u1', p_tipo: 'mes_habilitado' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Persona Todas' }));
  await waitFor(() => expect(ultima()?.[1]).toEqual({ ...sin, p_tipo: 'mes_habilitado' }));
});

it('filtra por fechas escritas como día/mes/año', async () => {
  await render(<Actividad />);
  await screen.findByText('Habilitó marzo 2027 · 40 cargos');
  await fireEvent.changeText(screen.getByLabelText('Desde (día/mes/año)'), '20/11/2026');
  await fireEvent.changeText(screen.getByLabelText('Hasta (día/mes/año)'), '27/11/2026');
  await fireEvent.press(screen.getByRole('button', { name: 'Filtrar por fecha' }));
  await waitFor(() => expect(ultima()?.[1]).toEqual({ ...sin, p_desde: '2026-11-20', p_hasta: '2026-11-27' }));
});

it('una fecha que no existe avisa y no vuelve a leer', async () => {
  await render(<Actividad />);
  await screen.findByText('Habilitó marzo 2027 · 40 cargos');
  const antes = rpc.mock.calls.length;
  await fireEvent.changeText(screen.getByLabelText('Desde (día/mes/año)'), '31/02/2026');
  await fireEvent.press(screen.getByRole('button', { name: 'Filtrar por fecha' }));
  expect(screen.getByText('Revisá las fechas. Escribilas como 27/11/2026.')).toBeTruthy();
  expect(rpc.mock.calls.length).toBe(antes);
});

it('con 200 registros avisa que hay más', async () => {
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve({ data: nombre === 'ver_actividad' ? Array.from({ length: 200 }, (_, i) => ({ ...registros[1], id: i })) : [], error: null })) as never);
  await render(<Actividad />);
  expect(await screen.findByText('Se muestran los últimos 200. Filtrá por fecha para ver los anteriores.')).toBeTruthy();
});

it('sin actividad lo dice', async () => {
  rpc.mockImplementation(((nombre: string) => Promise.resolve({ data: nombre === 'ver_actividad' ? [] : [], error: null })) as never);
  await render(<Actividad />);
  expect(await screen.findByText('No hay actividad con esos filtros.')).toBeTruthy();
});

it('si la base falla muestra el error y deja reintentar', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
  await render(<Actividad />);
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Habilitó marzo 2027 · 40 cargos')).toBeTruthy();
});
