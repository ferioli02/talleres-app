import { Stack } from 'expo-router';

import { Acceso } from '@/components/Acceso';
import { DosPasos } from '@/components/DosPasos';
import { useSesion } from '@/lib/sesion';

export default function Layout() {
  const { usuarioId } = useSesion();
  // Con otra cuenta se vuelve a revisar la verificación desde cero.
  return (
    <Acceso roles={['admin']}>
      <DosPasos key={usuarioId ?? ''}>
        <Stack screenOptions={{ headerShown: false }} />
      </DosPasos>
    </Acceso>
  );
}
