import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Padron from '@/app/comision/padron';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/lib/excel-web', () => ({ descargarExcel: jest.fn(), leerExcel: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: (f: () => void) => require('react').useEffect(f, []) }));

const fila = (i: number, o: object = {}) => ({
  id: `id${i}`, numero_socio: i, apellido: `Apellido${i}`, nombre: 'N', dni_final: '123', estado: 'activo', categorias: { nombre: '2016' }, tipos_cuota: { nombre: 'Común', monto: 1000 }, ...o,
});

function conPaginas(paginas: unknown[][]) {
  const rangos: [number, number][] = [];
  const consulta = {
    order: () => consulta,
    range: (a: number, b: number) => {
      rangos.push([a, b]);
      return Promise.resolve({ data: paginas[rangos.length - 1] ?? [], error: null });
    },
  };
  jest.mocked(supabase.from).mockReturnValue({ select: () => consulta } as never);
  return rangos;
}

it('pide de a 1000 hasta una página corta y muestra todo', async () => {
  const primera = Array.from({ length: 1000 }, (_, i) => fila(i + 1));
  const rangos = conPaginas([primera, [fila(2001, { apellido: 'Zárate' })]]);
  await render(<Padron />);
  expect(await screen.findByText('Zárate, N')).toBeTruthy();
  expect(rangos).toEqual([[0, 999], [1000, 1999]]);
});

it('el buscador filtra las filas', async () => {
  conPaginas([[fila(1, { apellido: 'Pérez' }), fila(2, { apellido: 'Gómez' })]]);
  await render(<Padron />);
  await screen.findByText('Pérez, N');
  await fireEvent.changeText(screen.getByLabelText('Buscar por apellido, nombre, número de socio o DNI'), 'gomez');
  expect(screen.queryByText('Pérez, N')).toBeNull();
  expect(screen.getByText('Gómez, N')).toBeTruthy();
});

it('muestra el DNI tapado', async () => {
  conPaginas([[fila(1, { dni_final: '456' })]]);
  await render(<Padron />);
  expect(await screen.findByText('**.***.456')).toBeTruthy();
});

it('si el buscador no encuentra a nadie lo dice', async () => {
  conPaginas([[fila(1, { apellido: 'Pérez' })]]);
  await render(<Padron />);
  await screen.findByText('Pérez, N');
  await fireEvent.changeText(screen.getByLabelText('Buscar por apellido, nombre, número de socio o DNI'), 'zzz');
  expect(screen.getByText('No hay chicos que coincidan.')).toBeTruthy();
});

describe('buscar por DNI', () => {
  const buscador = () => screen.getByLabelText('Buscar por apellido, nombre, número de socio o DNI');

  beforeEach(() => {
    jest.clearAllMocks();
    conPaginas([[fila(1, { apellido: 'Pérez' }), fila(2, { apellido: 'Gómez' })]]);
  });

  it('con 7 u 8 números busca el DNI completo en la base y muestra ese socio', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({ data: 'id2', error: null } as never);
    await render(<Padron />);
    await screen.findByText('Pérez, N');
    await fireEvent.changeText(buscador(), '12.345.678');
    await waitFor(() => expect(screen.queryByText('Pérez, N')).toBeNull());
    expect(supabase.rpc).toHaveBeenCalledWith('buscar_chico_por_dni', { p_dni: '12345678' });
    expect(screen.getByText('Gómez, N')).toBeTruthy();
  });

  it('si ningún socio tiene ese DNI lo dice', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    await render(<Padron />);
    await screen.findByText('Pérez, N');
    await fireEvent.changeText(buscador(), '1234567');
    expect(await screen.findByText('No hay chicos que coincidan.')).toBeTruthy();
    expect(screen.queryByText('Gómez, N')).toBeNull();
  });

  it('si la búsqueda falla muestra el error', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
    await render(<Padron />);
    await screen.findByText('Pérez, N');
    await fireEvent.changeText(buscador(), '12345678');
    expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  });

  it('con menos números busca por número de socio sin ir a la base', async () => {
    await render(<Padron />);
    await screen.findByText('Pérez, N');
    await fireEvent.changeText(buscador(), '2');
    expect(screen.getByText('Gómez, N')).toBeTruthy();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});

it('si falla muestra el error y Reintentar', async () => {
  jest.mocked(supabase.from).mockReturnValue({ select: () => ({ order: function () { return this; }, range: () => Promise.resolve({ data: null, error: { message: 'x' } }) }) } as never);
  await render(<Padron />);
  expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
});

describe('Excel', () => {
  const { router } = jest.requireMock('expo-router');
  const { descargarExcel } = jest.requireMock('@/lib/excel-web');
  const { Platform } = jest.requireActual('react-native');

  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = 'web';
    conPaginas([[fila(1)]]);
  });

  it('Importar lleva a la pantalla de importar', async () => {
    await render(<Padron />);
    await fireEvent.press(screen.getByRole('button', { name: 'Importar desde Excel' }));
    expect(router.push).toHaveBeenCalledWith('/comision/importar');
  });

  function exportando(paginas: unknown[][]) {
    const rangos: [number, number][] = [];
    const consulta: { order: jest.Mock; range: (a: number, b: number) => Promise<unknown> } = {
      order: jest.fn(() => consulta),
      range: (a: number, b: number) => {
        rangos.push([a, b]);
        return Promise.resolve({ data: paginas[rangos.length - 1] ?? [], error: null });
      },
    };
    jest.mocked(supabase.rpc).mockReturnValue(consulta as never);
    return { rangos, consulta };
  }
  const chico = (i: number) => ({ numero_socio: i, dni: '12345678', apellido: 'A', nombre: 'B', fecha_nacimiento: '2015-04-05', categoria: null, tipo_cuota: null, estado: 'activo' });

  it('Exportar pide el padrón de a 1000 hasta una página corta y baja un solo archivo', async () => {
    const { rangos, consulta } = exportando([Array.from({ length: 1000 }, (_, i) => chico(i + 1)), [chico(1001)]]);
    await render(<Padron />);
    await fireEvent.press(screen.getByRole('button', { name: 'Exportar a Excel' }));
    await waitFor(() => expect(descargarExcel).toHaveBeenCalledTimes(1));
    expect(supabase.rpc).toHaveBeenCalledWith('exportar_padron');
    expect(consulta.order).toHaveBeenCalledWith('numero_socio');
    expect(rangos).toEqual([[0, 999], [1000, 1999]]);
    expect(descargarExcel.mock.calls[0][0]).toHaveLength(1002);
    expect(descargarExcel.mock.calls[0][1]).toMatch(/^padron-talleres-\d{4}-\d{2}-\d{2}\.xlsx$/);
  });

  it('si la exportación falla muestra el error', async () => {
    jest.mocked(supabase.rpc).mockReturnValue({ order: function () { return this; }, range: () => Promise.resolve({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } }) } as never);
    await render(<Padron />);
    await fireEvent.press(screen.getByRole('button', { name: 'Exportar a Excel' }));
    expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
    expect(descargarExcel).not.toHaveBeenCalled();
  });

  it('en el celular no hay botones y avisa', async () => {
    Platform.OS = 'ios';
    await render(<Padron />);
    expect(screen.queryByRole('button', { name: 'Exportar a Excel' })).toBeNull();
    expect(screen.getByText('Importar y exportar el padrón se hace desde la compu.')).toBeTruthy();
  });
});
