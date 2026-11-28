import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import Reglamento from '@/app/(entrar)/reglamento';
import Emergencias from '@/app/familia/emergencias';
import ReglamentoFamilia from '@/app/familia/reglamento';
import { AvisoReglamento } from '@/components/AvisoReglamento';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
  useFocusEffect: (f: () => void) => require('react').useEffect(f, []),
}));

const rpc = jest.mocked(supabase.rpc);
const { router } = jest.requireMock('expo-router');

const vigente = (o: object = {}) => ({ version: 2, texto: 'Artículo 1. Se juega limpio.', creado_en: '2026-11-28T02:30:00Z', cambio_desde_que_acepte: false, ...o });

beforeEach(() => jest.clearAllMocks());

describe('pantalla del reglamento', () => {
  it('antes del registro muestra el reglamento vigente y su versión, y el aviso de datos', async () => {
    rpc.mockImplementation(((n: string) =>
      Promise.resolve({ data: n === 'datos_club' ? [{ clave: 'aviso_datos', valor: 'Los datos se usan solo para el club.' }] : [vigente()], error: null })) as never);
    await render(<Reglamento />);
    expect(await screen.findByText('Artículo 1. Se juega limpio.')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('reglamento_vigente');
    expect(screen.getByText('Versión 2, del 27/11/2026')).toBeTruthy();
    expect(await screen.findByText('Los datos se usan solo para el club.')).toBeTruthy();
    expect(screen.queryByText(/\[AVISO/)).toBeNull();
  });

  it('sin aviso de uso de datos cargado lo dice', async () => {
    rpc.mockImplementation(((n: string) => Promise.resolve({ data: n === 'datos_club' ? [{ clave: 'cobertura_medica', valor: 'x' }] : [vigente()], error: null })) as never);
    await render(<Reglamento />);
    expect(await screen.findByText('El club todavía no cargó el aviso de uso de datos.')).toBeTruthy();
  });

  it('sin reglamento cargado lo dice', async () => {
    rpc.mockResolvedValue({ data: [], error: null } as never);
    await render(<Reglamento />);
    expect(await screen.findByText('El club todavía no cargó el reglamento.')).toBeTruthy();
    expect(await screen.findByText('El club todavía no cargó el aviso de uso de datos.')).toBeTruthy();
  });

  it('si la base falla muestra el error y deja reintentar', async () => {
    rpc.mockImplementation(((n: string) => Promise.resolve(n === 'datos_club' ? { data: [], error: null } : { data: null, error: { message: 'x' } })) as never);
    await render(<Reglamento />);
    expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
    rpc.mockImplementation(((n: string) => Promise.resolve({ data: n === 'datos_club' ? [] : [vigente()], error: null })) as never);
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Artículo 1. Se juega limpio.')).toBeTruthy();
  });

  it('la familia que ya aceptó lo lee en su propia pantalla, con una vuelta al inicio', async () => {
    rpc.mockResolvedValue({ data: [vigente()], error: null } as never);
    await render(<ReglamentoFamilia />);
    expect(await screen.findByText('Artículo 1. Se juega limpio.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toBeTruthy();
  });
});

describe('aviso de que el reglamento cambió', () => {
  it('aparece si cambió desde que aceptó', async () => {
    rpc.mockResolvedValue({ data: [vigente({ cambio_desde_que_acepte: true })], error: null } as never);
    await render(<AvisoReglamento />);
    expect(await screen.findByText('El reglamento cambió. Leelo acá.')).toBeTruthy();
  });

  it('no aparece si no cambió, si no hay reglamento o si la lectura falla', async () => {
    for (const respuesta of [{ data: [vigente()], error: null }, { data: [], error: null }, { data: null, error: { message: 'x' } }]) {
      rpc.mockResolvedValue(respuesta as never);
      const { unmount } = await render(<AvisoReglamento />);
      await waitFor(() => expect(rpc).toHaveBeenCalled());
      expect(screen.queryByText('El reglamento cambió. Leelo acá.')).toBeNull();
      await unmount();
      jest.clearAllMocks();
    }
  });

  it('al tocarlo marca el reglamento como visto, lleva a leerlo y desaparece', async () => {
    rpc.mockImplementation(((nombre: string) =>
      Promise.resolve(nombre === 'reglamento_vigente' ? { data: [vigente({ cambio_desde_que_acepte: true })], error: null } : { data: null, error: null })) as never);
    await render(<AvisoReglamento />);
    await fireEvent.press(await screen.findByText('El reglamento cambió. Leelo acá.'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/familia/reglamento'));
    expect(rpc).toHaveBeenCalledWith('marcar_reglamento_visto');
    expect(screen.queryByText('El reglamento cambió. Leelo acá.')).toBeNull();
  });

  it('si no se pudo marcar como visto igual lleva a leerlo y el aviso sigue', async () => {
    rpc.mockImplementation(((nombre: string) =>
      Promise.resolve(nombre === 'reglamento_vigente' ? { data: [vigente({ cambio_desde_que_acepte: true })], error: null } : { data: null, error: { message: 'x' } })) as never);
    await render(<AvisoReglamento />);
    await fireEvent.press(await screen.findByText('El reglamento cambió. Leelo acá.'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/familia/reglamento'));
    expect(screen.getByText('El reglamento cambió. Leelo acá.')).toBeTruthy();
  });
});

describe('emergencias', () => {
  const datos = [
    { clave: 'cobertura_medica', valor: 'Emergencias SA' },
    { clave: 'contacto_seguro', valor: 'Lucía, 221 444-0000' },
    { clave: 'telefono_cobertura', valor: '0800 333-1234' },
  ];

  it('107 y 911 se tocan para llamar, aunque todavía no hayan cargado los datos', async () => {
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    rpc.mockReturnValue(new Promise(() => {}) as never);
    await render(<Emergencias />);
    await fireEvent.press(screen.getByRole('link', { name: 'Llamar al 107 (emergencias médicas)' }));
    expect(abrir).toHaveBeenCalledWith('tel:107');
    await fireEvent.press(screen.getByRole('link', { name: 'Llamar al 911 (policía y emergencias)' }));
    expect(abrir).toHaveBeenCalledWith('tel:911');
  });

  it('muestra la cobertura, el contacto del seguro y el teléfono de la cobertura, que también se toca', async () => {
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    rpc.mockResolvedValue({ data: datos, error: null } as never);
    await render(<Emergencias />);
    expect(await screen.findByText('Cobertura médica: Emergencias SA')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('datos_club');
    expect(screen.getByText('Contacto del seguro: Lucía, 221 444-0000')).toBeTruthy();
    expect(screen.getByText('Teléfono de la cobertura:')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Llamar al 0800 333-1234' }));
    expect(abrir).toHaveBeenCalledWith('tel:08003331234');
  });

  it('un dato que falta no muestra su línea ni rompe', async () => {
    rpc.mockResolvedValue({ data: [{ clave: 'cobertura_medica', valor: 'Emergencias SA' }], error: null } as never);
    await render(<Emergencias />);
    expect(await screen.findByText('Cobertura médica: Emergencias SA')).toBeTruthy();
    expect(screen.queryByText(/Teléfono de la cobertura/)).toBeNull();
    expect(screen.queryByText(/Contacto del seguro/)).toBeNull();
    expect(screen.getByText('107 (emergencias médicas)')).toBeTruthy();
  });

  it('sin ningún dato cargado solo quedan 107 y 911', async () => {
    rpc.mockResolvedValue({ data: [], error: null } as never);
    await render(<Emergencias />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByText(/Cobertura médica/)).toBeNull();
    expect(screen.getByText('911 (policía y emergencias)')).toBeTruthy();
  });

  it('un teléfono sin números se muestra pero no se toca', async () => {
    rpc.mockResolvedValue({ data: [{ clave: 'telefono_cobertura', valor: 'preguntar en secretaría' }], error: null } as never);
    await render(<Emergencias />);
    expect(await screen.findByText('Teléfono de la cobertura: preguntar en secretaría')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Llamar al preguntar/ })).toBeNull();
  });

  it('si no cargan los datos avisa y deja reintentar, sin perder el 107 y el 911', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as never);
    await render(<Emergencias />);
    expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
    expect(screen.getByText('107 (emergencias médicas)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });
});
