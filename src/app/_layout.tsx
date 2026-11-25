import { Archivo_400Regular, Archivo_700Bold, Archivo_800ExtraBold, useFonts } from '@expo-google-fonts/archivo';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { SesionProvider } from '@/lib/sesion';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [cargaron, errorDeFuentes] = useFonts({ Archivo_400Regular, Archivo_700Bold, Archivo_800ExtraBold });
  const listo = cargaron || errorDeFuentes != null;

  useEffect(() => {
    if (listo) SplashScreen.hideAsync();
  }, [listo]);

  if (!listo) return null;
  return (
    <SesionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SesionProvider>
  );
}
