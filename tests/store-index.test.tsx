import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import Cuotas from '@/app/store/index';
import { supabase } from '@/lib/supabase';

const mockPush = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
// El resumen tiene sus propias pruebas (resumen-cobranza.test.tsx): acá solo se ve que está.
jest.mock('@/components/ResumenCobranza', () => ({ ResumenCobranza: () => require('react').createElement(require('react-native').Text, null, 'resumen del mes') }));
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useFocusEffect: (f: () => void) => require('react').useEffect(f, []),
}));

const rpc = jest.mocked(supabase.rpc);

const socios = [
  { chico_id: 'a', numero_socio: 7, apellido: 'Pérez', nombre: 'Juan', dni: '**.***.456', categoria: '2016', debe: true, deuda: 27345 },
  { chico_id: 'b', numero_socio: 9, apellido: 'Gómez', nombre: 'Lola', dni: '**.***.123', categoria: '2014', debe: false, deuda: 0 },
];

beforeEach(() => {
  jest.clearAllMocks();
  rpc.mockResolvedValue({ data: socios, error: null } as never);
});

it('lista a los socios con Debe / Al día y el DNI tapado', async () => {
  await render(<Cuotas />);
  expect(await screen.findByText('Pérez, Juan')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('estado_socios', { p_texto: null });
  expect(within(screen.getByRole('link', { name: 'Pérez, Juan' })).getByText('Debe')).toBeTruthy();
  expect(within(screen.getByRole('link', { name: 'Gómez, Lola' })).getByText('Al día')).toBeTruthy();
  expect(screen.getByText('$ 27.345,00')).toBeTruthy();
  expect(screen.getByText('**.***.456')).toBeTruthy();
  expect(screen.getByText('**.***.123')).toBeTruthy();
});

it('suma arriba el resumen del mes', async () => {
  await render(<Cuotas />);
  expect(await screen.findByText('resumen del mes')).toBeTruthy();
});

it('el filtro Deben deja solo a los que deben, y Al día a los otros', async () => {
  await render(<Cuotas />);
  await screen.findByText('Pérez, Juan');
  await fireEvent.press(screen.getByRole('button', { name: 'Mostrar Deben' }));
  expect(screen.getByText('Pérez, Juan')).toBeTruthy();
  expect(screen.queryByText('Gómez, Lola')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Mostrar Al día' }));
  expect(screen.queryByText('Pérez, Juan')).toBeNull();
  expect(screen.getByText('Gómez, Lola')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Mostrar Todos' }));
  expect(screen.getByText('Pérez, Juan')).toBeTruthy();
});

it('buscar manda el texto a la base', async () => {
  await render(<Cuotas />);
  await screen.findByText('Pérez, Juan');
  await fireEvent.changeText(screen.getByLabelText('Buscar por nombre, número de socio o DNI'), ' 12345678 ');
  await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
  await waitFor(() => expect(rpc).toHaveBeenLastCalledWith('estado_socios', { p_texto: '12345678' }));
});

it('buscar con el campo vacío trae a todos', async () => {
  await render(<Cuotas />);
  await screen.findByText('Pérez, Juan');
  await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
  expect(rpc).toHaveBeenLastCalledWith('estado_socios', { p_texto: null });
});

it('al tocar un socio va a su pantalla con su nombre y número', async () => {
  await render(<Cuotas />);
  await fireEvent.press(await screen.findByRole('link', { name: 'Pérez, Juan' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/store/socio/[id]', params: { id: 'a', nombre: 'Pérez, Juan', socio: '7' } });
});

it('no hay botones de perdonar, habilitar meses ni aprobar (prueba 29)', async () => {
  await render(<Cuotas />);
  await screen.findByText('Pérez, Juan');
  expect(screen.queryByText(/perdonar|habilitar|aprobar/i)).toBeNull();
});

it('sin resultados lo dice', async () => {
  rpc.mockResolvedValueOnce({ data: [], error: null } as never);
  await render(<Cuotas />);
  expect(await screen.findByText('No hay socios para mostrar.')).toBeTruthy();
});

it('si la base falla muestra el mensaje y reintenta', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
  await render(<Cuotas />);
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Pérez, Juan')).toBeTruthy();
});
