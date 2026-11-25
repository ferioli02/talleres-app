import { Redirect } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { Boton } from '@/components/Boton';
import { Pantalla } from '@/components/Pantalla';
import { inicioSegunRoles } from '@/lib/rutas';
import { useSesion } from '@/lib/sesion';
import { colores, letra } from '@/lib/tema';

export default function Index() {
  const { cargando, error, usuarioId, aceptoReglamento, roles, refrescar } = useSesion();
  if (error && !usuarioId) {
    return (
      <Pantalla>
        <Text style={styles.texto}>{error}</Text>
        <Boton texto="Reintentar" onPress={refrescar} />
      </Pantalla>
    );
  }
  if (cargando) return null;
  if (!usuarioId) return <Redirect href="/(entrar)/entrar" />;
  if (!aceptoReglamento) return <Redirect href="/(entrar)/aceptar" />;
  return <Redirect href={inicioSegunRoles(roles)} />;
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
});
