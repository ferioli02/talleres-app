import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { colores } from '@/lib/tema';

export function Pantalla({ children }: { children: ReactNode }) {
  return (
    <ScrollView style={styles.fondo} contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
      <View style={styles.columna}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.blanco },
  contenido: { flexGrow: 1, padding: 20 },
  columna: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 16 },
});
