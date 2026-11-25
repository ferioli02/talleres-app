import { Stack } from 'expo-router';

import { Acceso } from '@/components/Acceso';

export default function Layout() {
  return (
    <Acceso roles={['comision', 'admin']}>
      <Stack screenOptions={{ headerShown: false }} />
    </Acceso>
  );
}
