import { StyleSheet, Text, View } from 'react-native';

import { HistorialPagos } from '@/components/HistorialPagos';
import { colores, letra } from '@/lib/tema';

export default function Pagos() {
  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Pagos
      </Text>
      <HistorialPagos />
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
});
