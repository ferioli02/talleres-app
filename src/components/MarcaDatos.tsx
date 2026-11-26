import { StyleSheet, Text, View } from 'react-native';

import { colores, letra } from '@/lib/tema';

// Tarjeta amarilla como la del árbitro, para el adulto cuyos datos no coinciden con el padrón.
export function MarcaDatos() {
  return (
    <View style={styles.fila}>
      <View style={styles.tarjeta} />
      <Text style={styles.texto}>Los datos no coinciden con el padrón</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tarjeta: { width: 14, height: 20, borderRadius: 2, backgroundColor: colores.amarilla },
  texto: { flexShrink: 1, fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
});
