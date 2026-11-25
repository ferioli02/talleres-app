import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Agregar from '@/app/(familia)/agregar';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() }, Link: ({ children }: { children: unknown }) => children }));

const rpc = jest.mocked(supabase.rpc);
const { router } = jest.requireMock('expo-router');

beforeEach(() => jest.clearAllMocks());

async function llenar() {
  await fireEvent.changeText(screen.getByLabelText('DNI'), '45.123.456');
  await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Juan');
  await fireEvent.changeText(screen.getByLabelText('Apellido'), 'Pérez');
  await fireEvent.changeText(screen.getByLabelText('Día de nacimiento'), '5');
  await fireEvent.changeText(screen.getByLabelText('Mes de nacimiento'), '3');
  await fireEvent.changeText(screen.getByLabelText('Año de nacimiento'), '2016');
}

it('carga el chico con DNI limpio y fecha ISO, y vuelve al inicio al tocar el botón', async () => {
  rpc.mockResolvedValue({ data: { chico_id: 'a', estado: 'pendiente' }, error: null } as never);
  await render(<Agregar />);
  await llenar();
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('Lo cargamos. La comisión lo revisa y te avisamos.')).toBeTruthy();
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith('cargar_chico', {
    p_dni: '45123456',
    p_nombre: 'Juan',
    p_apellido: 'Pérez',
    p_fecha_nacimiento: '2016-03-05',
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Volver al inicio' }));
  expect(router.replace).toHaveBeenCalledWith('/(familia)');
});

it('si queda aprobado lo dice', async () => {
  rpc.mockResolvedValue({ data: { chico_id: 'a', estado: 'aprobado' }, error: null } as never);
  await render(<Agregar />);
  await llenar();
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('Listo, ya está en tu cuenta.')).toBeTruthy();
});

it('dos toques seguidos hacen una sola llamada', async () => {
  rpc.mockReturnValue(new Promise(() => {}) as never);
  await render(<Agregar />);
  await llenar();
  const boton = screen.getByRole('button', { name: 'Agregar chico' });
  await act(async () => {
    fireEvent.press(boton);
    fireEvent.press(boton);
  });
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('valida en el cliente antes de llamar', async () => {
  await render(<Agregar />);
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('El DNI tiene que tener 7 u 8 números, sin puntos.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('DNI'), '45123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('Completá el nombre y el apellido.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Juan');
  await fireEvent.changeText(screen.getByLabelText('Apellido'), 'Pérez');
  await fireEvent.changeText(screen.getByLabelText('Día de nacimiento'), '31');
  await fireEvent.changeText(screen.getByLabelText('Mes de nacimiento'), '2');
  await fireEvent.changeText(screen.getByLabelText('Año de nacimiento'), '2016');
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('Revisá la fecha de nacimiento.')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it('si la base rechaza muestra el mensaje y conserva lo escrito', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Ese chico está dado de baja. Hablá con la comisión.' } } as never);
  await render(<Agregar />);
  await llenar();
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('Ese chico está dado de baja. Hablá con la comisión.')).toBeTruthy();
  expect(screen.getByLabelText('DNI').props.value).toBe('45.123.456');
  expect(screen.getByLabelText('Nombre').props.value).toBe('Juan');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar chico' })).toBeEnabled());
  expect(router.replace).not.toHaveBeenCalled();
});

it('si la llamada tira una excepción el botón vuelve a estar disponible', async () => {
  rpc.mockRejectedValue(new Error('red') as never);
  await render(<Agregar />);
  await llenar();
  await fireEvent.press(screen.getByRole('button', { name: 'Agregar chico' }));
  expect(await screen.findByText('No se pudo completar. Probá de nuevo en un rato.')).toBeTruthy();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar chico' })).toBeEnabled());
});
