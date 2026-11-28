import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Carnet } from '@/components/Carnet';
import { colores } from '@/lib/tema';

it('muestra nombre completo, categoría y número de socio', async () => {
  await render(<Carnet nombre="Juan" apellido="Pérez" categoria="2016" numeroSocio={123} />);
  expect(screen.getByText('Juan Pérez')).toBeTruthy();
  expect(screen.getByText('Categoría 2016')).toBeTruthy();
  expect(screen.getByText('Socio')).toBeTruthy();
  expect(screen.getByText('123')).toBeTruthy();
});

it('se anuncia como un solo grupo', async () => {
  await render(<Carnet nombre="Juan" apellido="Pérez" categoria="2016" numeroSocio={123} />);
  expect(screen.getByLabelText('Carnet de socio de Juan Pérez, número 123')).toBeTruthy();
});

it('sin categoría no escribe la línea', async () => {
  await render(<Carnet nombre="Juan" apellido="Pérez" categoria={null} numeroSocio={123} />);
  expect(screen.queryByText(/Categoría/)).toBeNull();
});

it('sin saber si debe, no muestra la tarjeta', async () => {
  await render(<Carnet nombre="Juan" apellido="Pérez" categoria="2016" numeroSocio={123} />);
  expect(screen.queryByText('Debe')).toBeNull();
  expect(screen.queryByText('Al día')).toBeNull();
});

it('al día: tarjeta verde', async () => {
  await render(<Carnet nombre="Juan" apellido="Pérez" categoria="2016" numeroSocio={123} debe={false} />);
  expect(screen.getByText('Al día')).toBeTruthy();
  expect(StyleSheet.flatten(screen.getByText('Al día').parent?.props.style).backgroundColor).toBe(colores.verde);
  expect(screen.getByLabelText('Carnet de socio de Juan Pérez, número 123, al día')).toBeTruthy();
});

it('debe: tarjeta amarilla', async () => {
  await render(<Carnet nombre="Juan" apellido="Pérez" categoria="2016" numeroSocio={123} debe />);
  expect(StyleSheet.flatten(screen.getByText('Debe').parent?.props.style).backgroundColor).toBe(colores.amarilla);
  expect(screen.getByLabelText('Carnet de socio de Juan Pérez, número 123, debe')).toBeTruthy();
});
