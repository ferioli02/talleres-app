import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import type { Rol } from '@/lib/rutas';
import { useSesion } from '@/lib/sesion';
import { colores, letra } from '@/lib/tema';

// Deja pasar a quien tiene sesión, aceptó el reglamento y tiene alguno de los roles pedidos.
export function Acceso({ roles, children }: { roles?: Rol[]; children: ReactNode }) {
  const sesion = useSesion();
  if (sesion.cargando) return null;
  if (!sesion.usuarioId) return <Redirect href="/(entrar)/entrar" />;
  if (!sesion.aceptoReglamento) return <Redirect href="/(entrar)/aceptar" />;
  if (roles && !roles.some((rol) => sesion.roles.includes(rol))) {
    return (
      <Pantalla>
        <Text style={styles.texto}>No tenés permiso para ver esto.</Text>
        <Enlace texto="Volver al inicio" href="/" />
      </Pantalla>
    );
  }
  return children;
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.negrita, fontSize: 18, color: colores.verdeNoche },
});
