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
const cargosDeuda = [
  { cargo_id: 11, concepto: 'Cuota marzo 2027', monto: 12345, vence: '2000-03-10', es_extra: false },
  { cargo_id: 12, concepto: 'Seguro', monto: 3000.5, vence: '2000-03-10', es_extra: true },
  { cargo_id: 13, concepto: 'Cuota abril 2027', monto: 12345, vence: '2999-04-10', es_extra: false },
];
let deuda: typeof cargosDeuda;
const perfiles = [{ id: 'a1', nombre: 'Ana' }, { id: 'a2', nombre: 'Beto' }];

beforeEach(() => {
  jest.clearAllMocks();
  deuda = cargosDeuda;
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
      : Promise.resolve({ data: f === 'estado_cuenta' ? deuda : null, error: null })) as never);
});

const acciones = () => rpc.mock.calls.filter(([f]) => f !== 'detalle_chico' && f !== 'estado_cuenta');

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

describe('lo que debe', () => {
  it('pide el estado de cuenta del chico y lista cada concepto con su monto y vencimiento', async () => {
    await render(<Detalle />);
    expect(await screen.findByText('Cuota marzo 2027')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('estado_cuenta', { p_chico: 'c1' });
    expect(screen.getByText('Seguro')).toBeTruthy();
    expect(screen.getAllByText('Venció el 10/03/2000')).toHaveLength(2);
    expect(screen.getByText('Vence el 10/04/2999')).toBeTruthy();
    expect(screen.getByText('$ 3.000,50')).toBeTruthy();
  });

  it('sin deuda lo dice y no ofrece cobrar', async () => {
    deuda = [];
    await render(<Detalle />);
    expect(await screen.findByText('No debe nada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cobrar en efectivo' })).toBeNull();
  });

  it('con dos casillas muestra el total y cobra solo esos cargos, con confirmación', async () => {
    await render(<Detalle />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Cuota marzo 2027, $ 12.345,00' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
    expect(screen.getByText('Total elegido: $ 15.345,50')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cobrar en efectivo' }));
    expect(screen.getByText('¿Cobraste $ 15.345,50 en efectivo?')).toBeTruthy();
    expect(acciones()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Cobrar en efectivo' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('cobrar_efectivo', { p_chico: 'c1', p_cargos: [11, 12] }));
    expect(acciones()).toHaveLength(1);
    expect(await screen.findByText('Cobro anotado: $ 15.345,50.')).toBeTruthy();
  });

  it('sin casillas marcadas no deja cobrar ni perdonar', async () => {
    await render(<Detalle />);
    await screen.findByText('Cuota marzo 2027');
    expect(screen.getByRole('button', { name: 'Cobrar en efectivo' }).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Perdonar deuda' }).props.accessibilityState.disabled).toBe(true);
  });

  it('marcar todo elige todos los cargos', async () => {
    await render(<Detalle />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Marcar todo' }));
    expect(screen.getByText('Total elegido: $ 27.690,50')).toBeTruthy();
  });

  it('perdonar sin motivo no deja confirmar; con motivo llama con los ids', async () => {
    await render(<Detalle />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
    expect(screen.getByRole('button', { name: 'Perdonar deuda' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Motivo del perdón'), '   ');
    expect(screen.getByRole('button', { name: 'Perdonar deuda' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Motivo del perdón'), 'Familia sin trabajo');
    await fireEvent.press(screen.getByRole('button', { name: 'Perdonar deuda' }));
    expect(acciones()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Perdonar deuda' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('perdonar_deuda', { p_cargos: [12], p_motivo: 'Familia sin trabajo' }));
    expect(await screen.findByText('Deuda perdonada.')).toBeTruthy();
  });

  it('si la base rechaza el cobro, muestra su mensaje y conserva las casillas', async () => {
    rpc.mockImplementation(((f: string) =>
      f === 'detalle_chico'
        ? { maybeSingle: () => Promise.resolve({ data: { dni: '**.***.456', fecha_nacimiento: '2016-03-05' }, error: null }) }
        : f === 'estado_cuenta'
          ? Promise.resolve({ data: deuda, error: null })
          : Promise.resolve({ data: null, error: { message: 'Alguno de esos cargos no se puede cobrar. Actualizá la pantalla y probá de nuevo.', code: 'P0001' } })) as never);
    await render(<Detalle />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cobrar en efectivo' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Cobrar en efectivo' }));
    expect(await screen.findByText('Alguno de esos cargos no se puede cobrar. Actualizá la pantalla y probá de nuevo.')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }).props.accessibilityState.checked).toBe(true);
  });
});
