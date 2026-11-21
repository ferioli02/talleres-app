import { render, screen } from '@testing-library/react-native';

import Inicio from '@/app/index';

it('muestra el nombre del club', async () => {
  await render(<Inicio />);
  expect(screen.getByText('Talleres')).toBeTruthy();
});
