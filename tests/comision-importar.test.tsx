import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import Importar from '@/app/comision/importar';
import { leerExcel } from '@/lib/excel-web';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/lib/excel-web', () => ({ leerExcel: jest.fn(), descargarExcel: jest.fn() }));
let mockElegir: (a: unknown) => Promise<void>;
jest.mock('@/components/ElegirArchivo', () => {
  const { Boton } = require('@/components/Boton');
  return {
    ElegirArchivo: ({ texto, alElegir, deshabilitado }: { texto: string; alElegir: (a: unknown) => Promise<void>; deshabilitado?: boolean }) => {
      mockElegir = alElegir;
      return <Boton texto={texto} deshabilitado={deshabilitado} onPress={() => alElegir({ name: 'padron.xlsx', size: 1000 })} />;
    },
  };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, Link: ({ children }: { children: unknown }) => children }));

const rpc = jest.mocked(supabase.rpc);
const encabezado = ['DNI', 'Apellido', 'Nombre', 'Fecha de nacimiento'];
const rowsOk = [encabezado, ['12345678', 'Paz', 'Ana', '2015-04-05']];

function respuestas(revision: object) {
  rpc.mockImplementation(((_f: string, a: { p_confirmar: boolean }) =>
    Promise.resolve({ data: a.p_confirmar ? { nuevos: 1, actualizados: 0, errores: [] } : revision, error: null })) as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  rpc.mockReset();
  Platform.OS = 'web';
  jest.mocked(leerExcel).mockResolvedValue(rowsOk as never);
});

it('en el celular avisa que se hace desde la compu', async () => {
  Platform.OS = 'ios';
  await render(<Importar />);
  expect(screen.getByText('Importar y exportar el padrón se hace desde la compu.')).toBeTruthy();
  expect(screen.queryByText('Elegir archivo')).toBeNull();
});

it('revisa sin confirmar, muestra el resumen y confirma una sola vez', async () => {
  respuestas({ nuevos: 1, actualizados: 2, errores: [{ fila: 3, motivo: 'DNI inválido.' }] });
  await render(<Importar />);
  expect(screen.queryByRole('button', { name: 'Confirmar importación' })).toBeNull();
  await fireEvent.press(screen.getByText('Elegir archivo'));
  expect(await screen.findByText('1 nuevos, 2 actualizados, 1 con errores')).toBeTruthy();
  expect(screen.getByText('Fila 4: DNI inválido.')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('importar_padron', { p_filas: [expect.objectContaining({ dni: '12345678', fecha_nacimiento: '2015-04-05' })], p_confirmar: false });

  const confirmar = screen.getByRole('button', { name: 'Confirmar importación' });
  await fireEvent.press(confirmar);
  await fireEvent.press(confirmar);
  expect(await screen.findByText('Listo: 1 nuevos, 0 actualizados.')).toBeTruthy();
  expect(rpc.mock.calls.filter(([, a]) => (a as { p_confirmar: boolean }).p_confirmar)).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Confirmar importación' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Volver al padrón' })).toBeTruthy();
});

it('sin filas válidas no ofrece confirmar', async () => {
  respuestas({ nuevos: 0, actualizados: 0, errores: [{ fila: 1, motivo: 'x' }] });
  await render(<Importar />);
  await fireEvent.press(screen.getByText('Elegir archivo'));
  await screen.findByText('0 nuevos, 0 actualizados, 1 con errores');
  expect(screen.queryByRole('button', { name: 'Confirmar importación' })).toBeNull();
});

it('si falta una columna lo dice y no llama a la base', async () => {
  jest.mocked(leerExcel).mockResolvedValue([['DNI']] as never);
  await render(<Importar />);
  await fireEvent.press(screen.getByText('Elegir archivo'));
  expect(await screen.findByText('Falta la columna Apellido.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('si el archivo no se puede leer lo dice', async () => {
  jest.mocked(leerExcel).mockRejectedValue(new Error('zip'));
  await render(<Importar />);
  await fireEvent.press(screen.getByText('Elegir archivo'));
  expect(await screen.findByText('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).')).toBeTruthy();
});

it('si la base falla al confirmar muestra el error y deja reintentar', async () => {
  rpc.mockResolvedValueOnce({ data: { nuevos: 1, actualizados: 0, errores: [] }, error: null } as never);
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'Se cayó.', code: 'P0001' } } as never);
  await render(<Importar />);
  await fireEvent.press(screen.getByText('Elegir archivo'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Confirmar importación' }));
  expect(await screen.findByText('Se cayó.')).toBeTruthy();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar importación' })).toBeEnabled());
});

const archivo = (size: number) => ({ name: 'p.xlsx', size });

it('rechaza un archivo de más de 2 MB sin leerlo', async () => {
  await render(<Importar />);
  await act(() => mockElegir(archivo(2 * 1024 * 1024 + 1)));
  expect(screen.getByText('El archivo es muy grande. Dividilo en partes.')).toBeTruthy();
  expect(leerExcel).not.toHaveBeenCalled();
});

it('rechaza más de 2000 filas y un archivo sin filas sin llamar a la base', async () => {
  const muchas = [encabezado, ...Array.from({ length: 2001 }, () => ['12345678', 'Paz', 'Ana', '2015-04-05'])];
  jest.mocked(leerExcel).mockResolvedValueOnce(muchas as never);
  await render(<Importar />);
  await act(() => mockElegir(archivo(10)));
  expect(screen.getByText('El archivo tiene más de 2000 filas. Dividilo en partes.')).toBeTruthy();
  jest.mocked(leerExcel).mockResolvedValueOnce([encabezado] as never);
  await act(() => mockElegir(archivo(10)));
  expect(screen.getByText('El archivo no tiene filas.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('ignora la revisión de un archivo reemplazado y confirma las filas del archivo revisado', async () => {
  const otro = [encabezado, ['87654321', 'Gil', 'Zoe', '2014-01-01']];
  let soltarA: (v: unknown) => void = () => {};
  rpc.mockImplementationOnce((() => new Promise((r) => (soltarA = r))) as never);
  rpc.mockResolvedValueOnce({ data: { nuevos: 1, actualizados: 0, errores: [] }, error: null } as never);
  rpc.mockResolvedValueOnce({ data: { nuevos: 1, actualizados: 0, errores: [] }, error: null } as never);
  await render(<Importar />);
  await act(async () => { mockElegir(archivo(10)); });
  expect(screen.getByRole('button', { name: 'Elegir archivo' })).toBeDisabled();
  jest.mocked(leerExcel).mockResolvedValue(otro as never);
  await act(() => mockElegir(archivo(10)));
  await act(async () => soltarA({ data: { nuevos: 9, actualizados: 9, errores: [] }, error: null }));
  expect(screen.queryByText('9 nuevos, 9 actualizados, 0 con errores')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Confirmar importación' })).toBeNull();
  await fireEvent.press(screen.getByText('Elegir archivo'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Confirmar importación' }));
  await screen.findByText('Listo: 1 nuevos, 0 actualizados.');
  expect(rpc.mock.calls[2][1]).toEqual({ p_filas: [expect.objectContaining({ dni: '87654321' })], p_confirmar: true });
});

it('al elegir otro archivo se borra el error anterior de confirmar', async () => {
  rpc.mockResolvedValueOnce({ data: { nuevos: 1, actualizados: 0, errores: [] }, error: null } as never);
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'Se cayó.', code: 'P0001' } } as never);
  rpc.mockResolvedValueOnce({ data: { nuevos: 1, actualizados: 0, errores: [] }, error: null } as never);
  await render(<Importar />);
  await fireEvent.press(screen.getByText('Elegir archivo'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Confirmar importación' }));
  await screen.findByText('Se cayó.');
  await fireEvent.press(screen.getByText('Elegir archivo'));
  await screen.findByRole('button', { name: 'Confirmar importación' });
  expect(screen.queryByText('Se cayó.')).toBeNull();
});
