import { render, screen } from '@testing-library/react-native';

import Sitemap from '@/app/_sitemap';

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require('react-native');
    return <Text>{`va a ${href}`}</Text>;
  },
}));

it('el mapa de rutas de Expo no se muestra: manda al inicio', async () => {
  await render(<Sitemap />);
  expect(screen.getByText('va a /')).toBeTruthy();
});
