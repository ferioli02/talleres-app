import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import Inicio from '@/app/familia/index';
import { supabase } from '@/lib/supabase';

const mockSalir = jest.fn();
let mockNombre = 'Ana';
let mockFoco = () => {};

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), functions: { invoke: jest.fn() } } }));
// El aviso del reglamento tiene sus propias pruebas (reglamento-familia.test.tsx).
jest.mock('@/components/AvisoReglamento', () => ({ AvisoReglamento: () => null }));
jest.mock('@/lib/sesion', () => ({ useSesion: () => ({ nombre: mockNombre, salir: mockSalir }) }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (f: () => void) => {
    mockFoco = f;
    require('react').useEffect(f, []);
  },
}));

const rpc = jest.mocked(supabase.rpc);
const invoke = jest.mocked(supabase.functions.invoke);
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

describe('cuotas', () => {
  const cargos = [
    { cargo_id: 1, concepto: 'Cuota marzo 2000', monto: 12345, vence: '2000-03-10', es_extra: false },
    { cargo_id: 2, concepto: 'Seguro', monto: 3000.5, vence: '2999-03-10', es_extra: true },
  ];
  const mias = (o: object) => [fila({ chico_id: 'a', nombre: 'Juan', apellido: 'Pérez', numero_socio: 7, monto_cuota: 9999, debe: false, deuda: 0, es_responsable: true, ...o })];
  const responder = (chicos: object[], deuda: object[] = cargos) =>
    rpc.mockImplementation((async (f: string) => ({ data: f === 'mis_chicos' ? chicos : deuda, error: null })) as never);

  it('con deuda vencida muestra la tarjeta amarilla "Debe"', async () => {
    responder(mias({ debe: true, deuda: 15345.5 }));
    await render(<Inicio />);
    expect(await screen.findByText('Debe')).toBeTruthy();
    expect(screen.getByLabelText('Carnet de socio de Juan Pérez, número 7, debe')).toBeTruthy();
  });

  it('sin deuda vencida muestra "Al día"', async () => {
    responder(mias({}));
    await render(<Inicio />);
    expect(await screen.findByText('Al día')).toBeTruthy();
  });

  it('un pendiente de aprobación (sin debe) no muestra tarjeta', async () => {
    responder(mias({ debe: null, deuda: null, numero_socio: null, estado_chico: 'pendiente' }));
    await render(<Inicio />);
    await screen.findByText('Pendiente de aprobación');
    expect(screen.queryByText('Debe')).toBeNull();
    expect(screen.queryByText('Al día')).toBeNull();
  });

  it('no pide el estado de cuenta hasta que se toca el carnet', async () => {
    responder(mias({ debe: true, deuda: 15345.5 }));
    await render(<Inicio />);
    await screen.findByText('Debe');
    expect(rpc).not.toHaveBeenCalledWith('estado_cuenta', expect.anything());
  });

  it('al tocar el carnet lista la cuota y el extra por separado, con vencimiento y total', async () => {
    responder(mias({ debe: true, deuda: 15345.5 }));
    await render(<Inicio />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, debe' }));
    expect(await screen.findByText('Cuota marzo 2000')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('estado_cuenta', { p_chico: 'a' });
    expect(screen.getByText('Seguro')).toBeTruthy();
    expect(screen.getByText('Venció el 10/03/2000')).toBeTruthy();
    expect(screen.getByText('Vence el 10/03/2999')).toBeTruthy();
    expect(screen.getByText('$ 12.345,00')).toBeTruthy();
    expect(screen.getByText('$ 3.000,50')).toBeTruthy();
    expect(screen.getByText('Total')).toBeTruthy();
    expect(screen.getByText('$ 15.345,50')).toBeTruthy();
  });

  it('el botón del carnet anuncia también si debe o está al día', async () => {
    responder(mias({ debe: true, deuda: 1 }));
    await render(<Inicio />);
    expect(await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, debe' })).toBeTruthy();
  });

  it('tocarlo otra vez lo cierra', async () => {
    responder(mias({ debe: true, deuda: 15345.5 }));
    await render(<Inicio />);
    const boton = await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, debe' });
    await fireEvent.press(boton);
    await screen.findByText('Cuota marzo 2000');
    await fireEvent.press(boton);
    expect(screen.queryByText('Cuota marzo 2000')).toBeNull();
  });

  it('al día y sin cargos dice que no debe nada', async () => {
    responder(mias({}), []);
    await render(<Inicio />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, al día' }));
    expect(await screen.findByText('No debés nada.')).toBeTruthy();
  });

  it('un vinculado que no es responsable ve el detalle, pero no puede pagar', async () => {
    responder(mias({ debe: true, deuda: 15345.5, es_responsable: false }));
    await render(<Inicio />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, debe' }));
    await screen.findByText('Cuota marzo 2000');
    expect(screen.queryByRole('button', { name: /pagar/i })).toBeNull();
    expect(screen.queryByText(/pagar/i)).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('si falla el detalle muestra el mensaje de la base', async () => {
    rpc.mockImplementation((async (f: string) =>
      f === 'mis_chicos' ? { data: mias({ debe: true }), error: null } : { data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } }) as never);
    await render(<Inicio />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, debe' }));
    expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  });

  describe('pagar con Mercado Pago', () => {
    const abrirDetalle = async (o: object = {}, deuda: object[] = cargos) => {
      responder(mias({ debe: true, deuda: 15345.5, ...o }), deuda);
      await render(<Inicio />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Ver cuotas de Juan Pérez, debe' }));
      await screen.findByText('Cuota marzo 2000');
    };

    it('el responsable elige cargos, toca pagar y se abre el link que devuelve la función', async () => {
      const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue();
      invoke.mockResolvedValue({ data: { url: 'https://mp.test/pagar' }, error: null } as never);
      await abrirDetalle();
      const pagar = screen.getByRole('button', { name: 'Pagar con Mercado Pago' });
      expect(pagar.props.accessibilityState.disabled).toBe(true);
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
      expect(screen.getByText('A pagar: $ 3.000,50')).toBeTruthy();
      await fireEvent.press(pagar);
      expect(invoke).toHaveBeenCalledWith('crear-pago', { body: { chico: 'a', cargos: [2] } });
      expect(abrir).toHaveBeenCalledWith('https://mp.test/pagar');
    });

    it('un cargo en proceso dice "Pago en proceso" y no se puede elegir', async () => {
      await abrirDetalle({}, [cargos[0], { ...cargos[1], en_proceso: true }]);
      expect(screen.getByText('Pago en proceso')).toBeTruthy();
      expect(screen.getAllByRole('checkbox')).toHaveLength(1);
      expect(screen.queryByRole('checkbox', { name: /Seguro/ })).toBeNull();
    });

    it('si la función rechaza, muestra su mensaje y no abre nada', async () => {
      const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue();
      const mensaje = 'Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos.';
      invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: mensaje }) } } } as never);
      await abrirDetalle();
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Pagar con Mercado Pago' }));
      expect(await screen.findByText(mensaje)).toBeTruthy();
      expect(abrir).not.toHaveBeenCalled();
    });

    it('si la función no devuelve el link, error claro y no abre nada', async () => {
      const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue();
      invoke.mockResolvedValue({ data: {}, error: null } as never);
      await abrirDetalle();
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Pagar con Mercado Pago' }));
      expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
      expect(abrir).not.toHaveBeenCalled();
    });

    it('si falla, vuelve a leer lo que debe y desmarca lo que pasó a "en proceso"', async () => {
      invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'en curso' }) } } } as never);
      await abrirDetalle();
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
      expect(screen.getByText('A pagar: $ 3.000,50')).toBeTruthy();
      responder(mias({ debe: true, deuda: 15345.5 }), [cargos[0], { ...cargos[1], en_proceso: true }]);
      await fireEvent.press(screen.getByRole('button', { name: 'Pagar con Mercado Pago' }));
      expect(await screen.findByText('Pago en proceso')).toBeTruthy();
      expect(screen.getByText('en curso')).toBeTruthy();
      expect(screen.queryByText(/^A pagar/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Pagar con Mercado Pago' }).props.accessibilityState.disabled).toBe(true);
    });

    it('si no hay conexión, el mensaje general', async () => {
      invoke.mockRejectedValue(new Error('red'));
      await abrirDetalle();
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Seguro, $ 3.000,50' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Pagar con Mercado Pago' }));
      expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
    });
  });
});

it('desde el inicio hay un botón a Emergencias, también si no cargan los chicos', async () => {
  const { router } = jest.requireMock('expo-router');
  rpc.mockResolvedValue({ data: null, error: { message: 'x' } } as never);
  await render(<Inicio />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Emergencias' }));
  expect(router.push).toHaveBeenCalledWith('/familia/emergencias');
});
