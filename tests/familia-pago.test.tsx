import { act, fireEvent, render, screen } from '@testing-library/react-native';

import VueltaDelPago from '@/app/familia/pago';
import { supabase } from '@/lib/supabase';

let mockParams: Record<string, string> = {};
const mockReplace = jest.fn();

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { replace: (h: string) => mockReplace(h) }, useLocalSearchParams: () => mockParams }));

const rpc = jest.mocked(supabase.rpc);
const NO_ACREDITADO = 'Todavía no se acreditó. Si pagaste, se va a ver en unos minutos.';
const responde = (estado: string) => rpc.mockResolvedValue({ data: estado, error: null } as never);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockParams = { intento: 'i1' };
});

afterEach(() => jest.useRealTimers());

// Deja pasar el tiempo y que terminen las consultas.
const esperar = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));

it('mientras confirma, lo dice y consulta el estado del intento', async () => {
  responde('en_proceso');
  await render(<VueltaDelPago />);
  expect(screen.getByText('Estamos confirmando tu pago…')).toBeTruthy();
  await esperar(0);
  expect(rpc).toHaveBeenCalledWith('estado_intento', { p_intento: 'i1' });
});

it('cuando se acredita, "Pago acreditado" y deja de consultar', async () => {
  responde('en_proceso');
  await render(<VueltaDelPago />);
  await esperar(0);
  responde('aprobado');
  await esperar(3000);
  expect(screen.getByText('Pago acreditado')).toBeTruthy();
  const llamadas = rpc.mock.calls.length;
  await esperar(30000);
  expect(rpc.mock.calls.length).toBe(llamadas);
});

it('si pasa un minuto sin acreditarse, avisa que todavía no se acreditó', async () => {
  responde('en_proceso');
  await render(<VueltaDelPago />);
  await esperar(61000);
  expect(screen.getByText(NO_ACREDITADO)).toBeTruthy();
  expect(screen.queryByText('Estamos confirmando tu pago…')).toBeNull();
});

it('rechazado: todavía no se acreditó', async () => {
  responde('rechazado');
  await render(<VueltaDelPago />);
  await esperar(0);
  expect(screen.getByText(NO_ACREDITADO)).toBeTruthy();
});

it('si los cargos ya estaban pagados, avisa que la comisión devuelve la plata y deja de consultar', async () => {
  responde('devolver');
  await render(<VueltaDelPago />);
  await esperar(0);
  expect(screen.getByText('Recibimos tu pago, pero esos cargos ya estaban pagados. La comisión te va a devolver la plata.')).toBeTruthy();
  expect(screen.queryByText('Pago acreditado')).toBeNull();
  await esperar(30000);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('sin intento en la dirección no consulta: todavía no se acreditó', async () => {
  mockParams = {};
  await render(<VueltaDelPago />);
  await esperar(0);
  expect(screen.getByText(NO_ACREDITADO)).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('si la consulta falla, sigue probando y al final avisa que todavía no se acreditó', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'x' } } as never);
  await render(<VueltaDelPago />);
  await esperar(61000);
  expect(screen.getByText(NO_ACREDITADO)).toBeTruthy();
});

it('vuelve al inicio de la familia', async () => {
  responde('aprobado');
  await render(<VueltaDelPago />);
  await esperar(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Volver al inicio' }));
  expect(mockReplace).toHaveBeenCalledWith('/familia');
});
