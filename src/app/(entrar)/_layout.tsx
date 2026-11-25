import { Redirect, Stack, useSegments } from 'expo-router';

import { useSesion } from '@/lib/sesion';

export default function EntrarLayout() {
  const { cargando, usuarioId, aceptoReglamento } = useSesion();
  const pantalla = (useSegments() as string[])[1];
  if (cargando) return null;
  if (usuarioId && aceptoReglamento) return <Redirect href="/" />;
  if (usuarioId && pantalla !== 'aceptar' && pantalla !== 'reglamento') return <Redirect href="/(entrar)/aceptar" />;
  if (!usuarioId && pantalla === 'aceptar') return <Redirect href="/(entrar)/entrar" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
