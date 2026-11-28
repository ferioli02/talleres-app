import { render, screen } from '@testing-library/react-native';

import Pagos from '@/app/store/pagos';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, [f]) }));

const rpc = jest.mocked(supabase.rpc);

it('el store ve el historial de pagos', async () => {
  rpc.mockResolvedValue({
    data: [{ pago_id: 1, fecha: '2026-11-28T02:30:00Z', chico: 'Pérez, Juan', numero_socio: 7, medio: 'efectivo', cobro: 'store', conceptos: ['Cuota marzo 2027'], total: 12345, a_devolver: true }],
    error: null,
  } as never);
  await render(<Pagos />);
  expect(await screen.findByText('Pérez, Juan (socio 7)')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('historial_pagos', { p_desde: null, p_hasta: null, p_medio: null, p_cobro: null, p_a_devolver: null });
  expect(screen.getByText('1 pago, $ 0,00 en total')).toBeTruthy();
  expect(screen.getByText('Para devolver')).toBeTruthy();
  expect(screen.getByText('Para devolver: $ 12.345,00')).toBeTruthy();
});
