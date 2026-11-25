import { StyleSheet, Text } from 'react-native';

import { Encabezado } from '@/components/Encabezado';
import { Pantalla } from '@/components/Pantalla';
import { colores, letra } from '@/lib/tema';

export default function Reglamento() {
  return (
    <Pantalla>
      <Encabezado titulo="Reglamento y datos" />
      <Text style={styles.texto}>[REGLAMENTO DEL CLUB]</Text>
      <Text style={styles.texto}>[AVISO DE USO DE DATOS]</Text>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
