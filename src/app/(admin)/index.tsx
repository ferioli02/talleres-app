import { StyleSheet, Text } from 'react-native';

import { Boton } from '@/components/Boton';
import { Encabezado } from '@/components/Encabezado';
import { Pantalla } from '@/components/Pantalla';
import { useSesion } from '@/lib/sesion';
import { colores, letra } from '@/lib/tema';

export default function Inicio() {
  const { salir } = useSesion();
  return (
    <Pantalla>
      <Encabezado titulo="Talleres" />
      <Text style={styles.texto}>En construcción</Text>
      <Boton texto="Cerrar sesión" variante="secundario" onPress={salir} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
