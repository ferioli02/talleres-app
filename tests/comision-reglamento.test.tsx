import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ReglamentoYDatos from '@/app/comision/reglamento';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => require('react').useEffect(f, []) }));

const rpc = jest.mocked(supabase.rpc);

let vigente: object[];
let versiones: object[];
let datos: object[];

beforeEach(() => {
  jest.clearAllMocks();
  vigente = [{ version: 2, texto: 'Texto vigente del club', creado_en: '2026-11-28T02:30:00Z', cambio_desde_que_acepte: false }];
  versiones = [
    { version: 2, creado_en: '2026-11-28T02:30:00Z', quien: 'Ana Gómez' },
    { version: 1, creado_en: '2026-11-20T15:00:00Z', quien: 'Beto Paz' },
  ];
  datos = [{ clave: 'whatsapp_club', valor: '221 555-1111' }];
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve({ data: nombre === 'reglamento_vigente' ? vigente : nombre === 'versiones_reglamento' ? versiones : nombre === 'datos_club' ? datos : null, error: null })) as never);
});

it('muestra la versión vigente en el editor, quién publicó cada versión y los datos guardados', async () => {
  await render(<ReglamentoYDatos />);
  expect(await screen.findByDisplayValue('Texto vigente del club')).toBeTruthy();
  expect(screen.getByText('Versión 2, publicada el 27/11/2026 23:30.')).toBeTruthy();
  expect(screen.getByText('Versión 2 (vigente). 27/11/2026 23:30. Ana Gómez.')).toBeTruthy();
  expect(screen.getByText('Versión 1. 20/11/2026 12:00. Beto Paz.')).toBeTruthy();
  expect(screen.getByDisplayValue('221 555-1111')).toBeTruthy();
});

it('sin reglamento publicado lo dice y el editor está vacío', async () => {
  vigente = [];
  versiones = [];
  datos = [];
  await render(<ReglamentoYDatos />);
  expect(await screen.findByText('Todavía no hay un reglamento publicado.')).toBeTruthy();
  expect(screen.getByLabelText('Texto del reglamento').props.value).toBe('');
  expect(screen.queryByText('Versiones publicadas')).toBeNull();
});

it('publicar pide confirmar y recién ahí manda el texto', async () => {
  await render(<ReglamentoYDatos />);
  await fireEvent.changeText(await screen.findByLabelText('Texto del reglamento'), 'Texto nuevo');
  await fireEvent.press(screen.getByRole('button', { name: 'Publicar versión nueva' }));
  expect(rpc).not.toHaveBeenCalledWith('publicar_reglamento', expect.anything());
  expect(screen.getByText('¿Publicar? No se puede borrar ni editar después.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Publicar versión nueva' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('publicar_reglamento', { p_texto: 'Texto nuevo' }));
  expect(rpc.mock.calls.filter(([n]) => n === 'publicar_reglamento')).toHaveLength(1);
  expect(await screen.findByText('Publicaste una versión nueva. Las familias ven el aviso en su inicio.')).toBeTruthy();
});

it('cancelar la confirmación no publica nada', async () => {
  await render(<ReglamentoYDatos />);
  await fireEvent.changeText(await screen.findByLabelText('Texto del reglamento'), 'Texto nuevo');
  await fireEvent.press(screen.getByRole('button', { name: 'Publicar versión nueva' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
  expect(rpc).not.toHaveBeenCalledWith('publicar_reglamento', expect.anything());
  expect(screen.getByRole('button', { name: 'Publicar versión nueva' })).toBeTruthy();
});

it('no publica un texto vacío ni el mismo texto', async () => {
  await render(<ReglamentoYDatos />);
  const campo = await screen.findByLabelText('Texto del reglamento');
  await fireEvent.press(screen.getByRole('button', { name: 'Publicar versión nueva' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Publicar versión nueva' }));
  expect(await screen.findByText('No cambiaste el texto.')).toBeTruthy();
  await fireEvent.changeText(campo, '   ');
  await fireEvent.press(screen.getByRole('button', { name: 'Publicar versión nueva' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Publicar versión nueva' }));
  expect(await screen.findByText('Escribí el reglamento.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalledWith('publicar_reglamento', expect.anything());
});

it('si la base rechaza la versión muestra el error', async () => {
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve(
      nombre === 'publicar_reglamento'
        ? { data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } }
        : { data: nombre === 'reglamento_vigente' ? vigente : nombre === 'versiones_reglamento' ? versiones : datos, error: null },
    )) as never);
  await render(<ReglamentoYDatos />);
  await fireEvent.changeText(await screen.findByLabelText('Texto del reglamento'), 'Texto nuevo');
  await fireEvent.press(screen.getByRole('button', { name: 'Publicar versión nueva' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar: Publicar versión nueva' }));
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
});

it('guarda solo los datos que cambiaron, y un dato vaciado se manda vacío', async () => {
  await render(<ReglamentoYDatos />);
  await fireEvent.changeText(await screen.findByLabelText('Cobertura médica'), ' Emergencias SA ');
  await fireEvent.changeText(screen.getByLabelText('WhatsApp del club'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar datos' }));
  expect(await screen.findByText('Datos guardados.')).toBeTruthy();
  const guardados = rpc.mock.calls.filter(([n]) => n === 'guardar_dato_club').map(([, a]) => a);
  expect(guardados).toEqual([
    { p_clave: 'cobertura_medica', p_valor: ' Emergencias SA ' },
    { p_clave: 'whatsapp_club', p_valor: '' },
  ]);
});

it('si no cambió ningún dato no llama a la base', async () => {
  await render(<ReglamentoYDatos />);
  await screen.findByDisplayValue('221 555-1111');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar datos' }));
  expect(await screen.findByText('Datos guardados.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalledWith('guardar_dato_club', expect.anything());
});

it('si guardar un dato falla muestra el error y no dice que guardó', async () => {
  rpc.mockImplementation(((nombre: string) =>
    Promise.resolve(
      nombre === 'guardar_dato_club'
        ? { data: null, error: { message: 'Escribí hasta 300 letras.', code: 'P0001' } }
        : { data: nombre === 'reglamento_vigente' ? vigente : nombre === 'versiones_reglamento' ? versiones : datos, error: null },
    )) as never);
  await render(<ReglamentoYDatos />);
  await fireEvent.changeText(await screen.findByLabelText('Contacto del seguro'), 'x');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar datos' }));
  expect(await screen.findByText('Escribí hasta 300 letras.')).toBeTruthy();
  expect(screen.queryByText('Datos guardados.')).toBeNull();
});

it('si la base falla al leer muestra el error y deja reintentar', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'No tenés permiso para hacer esto.', code: 'P0001' } } as never);
  await render(<ReglamentoYDatos />);
  expect(await screen.findByText('No tenés permiso para hacer esto.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByDisplayValue('Texto vigente del club')).toBeTruthy();
});

describe('aviso de uso de datos', () => {
  it('se edita en esta pantalla y se guarda como dato aviso_datos', async () => {
    datos = [{ clave: 'aviso_datos', valor: 'Aviso viejo' }];
    await render(<ReglamentoYDatos />);
    expect(await screen.findByDisplayValue('Aviso viejo')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Texto del aviso de uso de datos'), 'Aviso nuevo');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar aviso' }));
    expect(await screen.findByText('Aviso guardado.')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('guardar_dato_club', { p_clave: 'aviso_datos', p_valor: 'Aviso nuevo' });
  });

  it('no aparece entre los datos del club ni los guarda ahí', async () => {
    datos = [{ clave: 'aviso_datos', valor: 'Aviso viejo' }];
    await render(<ReglamentoYDatos />);
    await screen.findByDisplayValue('Aviso viejo');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar datos' }));
    expect(rpc).not.toHaveBeenCalledWith('guardar_dato_club', expect.anything());
  });

  it('si la base rechaza el aviso muestra el error', async () => {
    rpc.mockImplementation(((n: string) =>
      Promise.resolve(n === 'guardar_dato_club' ? { data: null, error: { message: 'Escribí hasta 20.000 letras.', code: 'P0001' } } : { data: n === 'reglamento_vigente' ? vigente : n === 'versiones_reglamento' ? versiones : datos, error: null })) as never);
    await render(<ReglamentoYDatos />);
    await fireEvent.changeText(await screen.findByLabelText('Texto del aviso de uso de datos'), 'x');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar aviso' }));
    expect(await screen.findByText('Escribí hasta 20.000 letras.')).toBeTruthy();
    expect(screen.queryByText('Aviso guardado.')).toBeNull();
  });
});
