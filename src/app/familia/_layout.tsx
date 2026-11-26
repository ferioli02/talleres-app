import { Stack } from 'expo-router';

import { Acceso } from '@/components/Acceso';

export default function Layout() {
  return (
    <Acceso>
      <Stack screenOptions={{ headerShown: false }} />
    </Acceso>
  );
}
