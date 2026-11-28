import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Cuotas from '@/app/comision/cuotas';
import { nombrePeriodo, periodosParaElegir } from '@/lib/meses';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, []) }));

const rpc = jest.mocked(supabase.rpc);

// Dos meses atrás ya venció seguro; el que viene no venció nunca.
const [viejo, , , , proximo] = periodosParaElegir(new Date());
let meses: { periodo: string; extras: { id: number; concepto: string; monto: number }[] }[];

beforeEach(() => {
  jest.clearAllMocks();
  meses = [];
  jest.mocked(supabase.from).mockImplementation(((t: string) => ({
    select: () => ({
      order: () =>
        Promise.resolve({
          data: t === 'categorias' ? [{ id: 1, nombre: '2016' }] : t === 'meses' ? meses : [{ id: 5, nombre: 'Común', monto: 12345, activo: true }],
          error: null,
        }),
    }),
  })) as never);
});

it('lista con monto formateado y crea un tipo leyendo el monto como se escribe', async () => {
  rpc.mockResolvedValue({ data: 6, error: null } as never);
  await render(<Cuotas />);
  expect(await screen.findByText('$ 12.345,00')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Nombre del tipo de cuota'), 'Hermanos');
  await fireEvent.changeText(screen.getByLabelText('Monto'), '9.500,50');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar tipo de cuota' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('guardar_tipo_cuota', { p_id: null, p_nombre: 'Hermanos', p_monto: 9500.5, p_activo: true }));
});

it('con un monto inválido avisa y no llama', async () => {
  await render(<Cuotas />);
  await screen.findByText('$ 12.345,00');
  await fireEvent.changeText(screen.getByLabelText('Monto'), 'mucho');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar tipo de cuota' }));
  expect(screen.getByText('Revisá el monto.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('si la base rechaza, muestra el mensaje y conserva lo escrito', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'Ya hay un tipo de cuota con ese nombre.', code: 'P0001' } } as never);
  await render(<Cuotas />);
  await screen.findByText('$ 12.345,00');
  await fireEvent.changeText(screen.getByLabelText('Nombre del tipo de cuota'), 'Común');
  await fireEvent.changeText(screen.getByLabelText('Monto'), '100');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar tipo de cuota' }));
  expect(await screen.findByText('Ya hay un tipo de cuota con ese nombre.')).toBeTruthy();
  expect(screen.getByLabelText('Nombre del tipo de cuota').props.value).toBe('Común');
});

describe('meses que se cobran', () => {
  it('lista los meses habilitados con sus extras', async () => {
    meses = [{ periodo: proximo, extras: [{ id: 1, concepto: 'Seguro', monto: 3000 }] }];
    await render(<Cuotas />);
    expect(await screen.findByText('Extra: Seguro, $ 3.000,00')).toBeTruthy();
    expect(screen.queryByRole('button', { name: `Mes a habilitar ${nombrePeriodo(proximo)}` })).toBeNull();
  });

  it('habilitar sin elegir mes avisa y no llama', async () => {
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Habilitar mes' }));
    expect(screen.getByText('Elegí un mes.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('habilita un mes que no venció sin preguntar y cuenta los cargos', async () => {
    rpc.mockResolvedValue({ data: 18, error: null } as never);
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes a habilitar ${nombrePeriodo(proximo)}` }));
    await fireEvent.press(screen.getByRole('button', { name: 'Habilitar mes' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('habilitar_mes', { p_periodo: proximo }));
    expect(await screen.findByText(`${nombrePeriodo(proximo)} habilitado. Se crearon 18 cargos.`)).toBeTruthy();
  });

  it('un mes cuyo día 10 ya pasó pide confirmación antes de llamar a la base', async () => {
    rpc.mockResolvedValue({ data: 1, error: null } as never);
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes a habilitar ${nombrePeriodo(viejo)}` }));
    await fireEvent.press(screen.getByRole('button', { name: 'Habilitar mes' }));
    expect(screen.getByText('Ese mes ya venció: quienes no paguen van a figurar con Debe. ¿Habilitarlo igual?')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Habilitarlo igual' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('habilitar_mes', { p_periodo: viejo }));
    expect(await screen.findByText(`${nombrePeriodo(viejo)} habilitado. Se creó 1 cargo.`)).toBeTruthy();
  });

  it('cancelar la confirmación no habilita nada', async () => {
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes a habilitar ${nombrePeriodo(viejo)}` }));
    await fireEvent.press(screen.getByRole('button', { name: 'Habilitar mes' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Habilitar mes' })).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('un error de la base se muestra tal cual', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Revisá el mes.', code: 'P0001' } } as never);
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes a habilitar ${nombrePeriodo(proximo)}` }));
    await fireEvent.press(screen.getByRole('button', { name: 'Habilitar mes' }));
    expect(await screen.findByText('Revisá el mes.')).toBeTruthy();
  });

  it('agrega un extra y aparece en la lista del mes', async () => {
    meses = [{ periodo: proximo, extras: [] }];
    rpc.mockImplementation((async () => {
      meses = [{ periodo: proximo, extras: [{ id: 1, concepto: 'Seguro', monto: 3000.5 }] }];
      return { data: 20, error: null };
    }) as never);
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes del extra ${nombrePeriodo(proximo)}` }));
    await fireEvent.changeText(screen.getByLabelText('Concepto del extra'), 'Seguro');
    await fireEvent.changeText(screen.getByLabelText('Monto del extra'), '3.000,50');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar extra' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('agregar_extra', { p_periodo: proximo, p_concepto: 'Seguro', p_monto: 3000.5 }));
    expect(await screen.findByText('Extra: Seguro, $ 3.000,50')).toBeTruthy();
    expect(screen.getByText('Extra agregado a 20 socios.')).toBeTruthy();
  });

  it('un extra sin mes o con monto inválido avisa y no llama', async () => {
    meses = [{ periodo: proximo, extras: [] }];
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Agregar extra' }));
    expect(screen.getByText('Elegí el mes.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: `Mes del extra ${nombrePeriodo(proximo)}` }));
    await fireEvent.changeText(screen.getByLabelText('Monto del extra'), 'mucho');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar extra' }));
    expect(screen.getByText('Revisá el monto.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('si la base rechaza el extra repetido, muestra el mensaje', async () => {
    meses = [{ periodo: proximo, extras: [] }];
    rpc.mockResolvedValue({ data: null, error: { message: 'Ese extra ya está cargado en ese mes.', code: 'P0001' } } as never);
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes del extra ${nombrePeriodo(proximo)}` }));
    await fireEvent.changeText(screen.getByLabelText('Concepto del extra'), 'Seguro');
    await fireEvent.changeText(screen.getByLabelText('Monto del extra'), '100');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar extra' }));
    expect(await screen.findByText('Ese extra ya está cargado en ese mes.')).toBeTruthy();
  });

  it('un extra en un mes ya vencido pide confirmación antes de llamar', async () => {
    meses = [{ periodo: viejo, extras: [] }];
    rpc.mockResolvedValue({ data: 5, error: null } as never);
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes del extra ${nombrePeriodo(viejo)}` }));
    await fireEvent.changeText(screen.getByLabelText('Concepto del extra'), 'Seguro');
    await fireEvent.changeText(screen.getByLabelText('Monto del extra'), '100');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar extra' }));
    expect(screen.getByText('Ese mes ya venció: quienes no paguen van a figurar con Debe. ¿Agregarlo igual?')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Agregarlo igual' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('agregar_extra', { p_periodo: viejo, p_concepto: 'Seguro', p_monto: 100 }));
  });

  it('cancelar la confirmación del extra no agrega nada', async () => {
    meses = [{ periodo: viejo, extras: [] }];
    await render(<Cuotas />);
    await fireEvent.press(await screen.findByRole('button', { name: `Mes del extra ${nombrePeriodo(viejo)}` }));
    await fireEvent.changeText(screen.getByLabelText('Monto del extra'), '100');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar extra' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Agregar extra' })).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });
});
