import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { colores, letra } from '@/lib/tema';

export function Encabezado({ titulo }: { titulo: string }) {
  return (
    <View style={styles.fila}>
      <Image source={require('../../assets/images/escudo.png')} accessibilityLabel="Escudo de Talleres" style={styles.escudo} />
      <Text accessibilityRole="header" style={styles.titulo}>
        {titulo}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  escudo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
  titulo: { flex: 1, fontFamily: letra.extra, fontSize: 24, color: colores.verdeNoche },
});
