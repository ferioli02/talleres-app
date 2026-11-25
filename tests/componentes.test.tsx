import { fireEvent, render, screen } from '@testing-library/react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';

describe('Boton', () => {
  it('llama a onPress', async () => {
    const onPress = jest.fn();
    await render(<Boton texto="Entrar" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('queda deshabilitado mientras carga', async () => {
    const onPress = jest.fn();
    await render(<Boton texto="Entrar" onPress={onPress} cargando />);
    const boton = screen.getByRole('button', { name: 'Entrar' });
    expect(boton).toBeDisabled();
    await fireEvent.press(boton);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('Campo', () => {
  it('muestra la etiqueta y el error, y avisa los cambios', async () => {
    const alCambiar = jest.fn();
    await render(<Campo etiqueta="Mail" valor="" alCambiar={alCambiar} tipo="mail" error="Falta el mail." />);
    await fireEvent.changeText(screen.getByLabelText('Mail'), 'a@b.com');
    expect(alCambiar).toHaveBeenCalledWith('a@b.com');
    expect(screen.getByText('Falta el mail.')).toBeTruthy();
  });
});
