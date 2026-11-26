import { StyleSheet, Text } from 'react-native';

import { colores, letra } from '@/lib/tema';

// Mensaje de error o de ayuda cerca de lo que falló.
export function Aviso({ texto }: { texto?: string | null }) {
  if (!texto) return null;
  return (
    <Text accessibilityRole="alert" style={styles.texto}>
      {texto}
    </Text>
  );
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
});
