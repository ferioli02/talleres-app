import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ResumenCobranza } from '@/components/ResumenCobranza';
import { supabase } from '@/lib/supabase';

let mockFoco = () => {};
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({
  useFocusEffect: (f: () => void) => {
    mockFoco = f;
    require('react').useEffect(f, []);
  },
}));

const rpc = jest.mocked(supabase.rpc);

const resumen = { esperado: 450000, cobrado: 300000.5, cobrado_efectivo: 125000, cobrado_mp: 180000.5, cobrado_store: 70000, socios_deben: 14, pendientes_aprobacion: 3 };
const mora = [
  { meses_adeudados: '1', socios: 9, total: 135000 },
  { meses_adeudados: '2', socios: 4, total: 120000 },
  { meses_adeudados: '3+', socios: 1, total: 60000 },
];

function respuestas(r: object = resumen, m: object[] = mora) {
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve(nombre === 'resumen_cobranza' ? { data: [r], error: null } : { data: m, error: null })) as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  respuestas();
});

it('muestra lo esperado, lo cobrado, por medio y lo del store, y cuántos deben', async () => {
  await render(<ResumenCobranza />);
  expect(await screen.findByText('$ 450.000,00')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('resumen_cobranza', { p_mes: null });
  expect(rpc).toHaveBeenCalledWith('morosidad');
  expect(screen.getByText('$ 300.000,50')).toBeTruthy();
  expect(screen.getByText('En efectivo')).toBeTruthy();
  expect(screen.getByText('$ 125.000,00')).toBeTruthy();
  expect(screen.getByText('$ 180.000,50')).toBeTruthy();
  expect(screen.getByText('Cobró el store')).toBeTruthy();
  expect(screen.getByText('$ 70.000,00')).toBeTruthy();
  expect(screen.getByText('14 socios con cuotas vencidas.')).toBeTruthy();
  expect(screen.getByText('3 para aprobar.')).toBeTruthy();
});

it('la morosidad muestra 1, 2 y 3 meses o más con socios y total', async () => {
  await render(<ResumenCobranza />);
  expect(await screen.findByText('1 mes')).toBeTruthy();
  expect(screen.getByText('2 meses')).toBeTruthy();
  expect(screen.getByText('3 meses o más')).toBeTruthy();
  expect(screen.getByText('9 socios')).toBeTruthy();
  expect(screen.getByText('1 socio')).toBeTruthy();
  expect(screen.getByText('$ 135.000,00')).toBeTruthy();
  expect(screen.getByText('$ 60.000,00')).toBeTruthy();
});

it('sin habilitar ni cobrar nada muestra ceros y que nadie debe', async () => {
  respuestas(
    { esperado: 0, cobrado: 0, cobrado_efectivo: 0, cobrado_mp: 0, cobrado_store: 0, socios_deben: 0, pendientes_aprobacion: 0 },
    [{ meses_adeudados: '1', socios: 0, total: 0 }, { meses_adeudados: '2', socios: 0, total: 0 }, { meses_adeudados: '3+', socios: 0, total: 0 }],
  );
  await render(<ResumenCobranza />);
  expect(await screen.findByText('Nadie tiene cuotas vencidas.')).toBeTruthy();
  expect(screen.getAllByText('$ 0,00').length).toBeGreaterThanOrEqual(5);
  expect(screen.queryByText(/para aprobar/)).toBeNull();
});

it('si la base falla avisa y deja reintentar', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
  rpc.mockResolvedValueOnce({ data: [], error: null } as never);
  await render(<ResumenCobranza />);
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  respuestas();
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('$ 450.000,00')).toBeTruthy();
});

it('se vuelve a leer al volver a la pantalla (por ejemplo, después de cobrar)', async () => {
  await render(<ResumenCobranza />);
  await screen.findByText('$ 300.000,50');
  respuestas({ ...resumen, cobrado: 315000.5 });
  await act(async () => {
    mockFoco();
  });
  expect(await screen.findByText('$ 315.000,50')).toBeTruthy();
});

it('se vuelve a leer cada 30 segundos mientras está abierta y deja de hacerlo al salir', async () => {
  jest.useFakeTimers();
  const { unmount } = await render(<ResumenCobranza />);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
  const antes = rpc.mock.calls.length;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(29000);
  });
  expect(rpc.mock.calls.length).toBe(antes);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(rpc.mock.calls.length).toBe(antes + 2);
  await unmount();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60000);
  });
  expect(rpc.mock.calls.length).toBe(antes + 2);
});
