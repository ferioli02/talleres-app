import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colores, letra } from '@/lib/tema';

// Con poco ancho la tabla se desliza hacia el costado en vez de apretarse.
export function Tabla({ children, minimo = 640 }: { children: ReactNode; minimo?: number }) {
  return (
    <ScrollView horizontal>
      <View style={{ minWidth: minimo, flexGrow: 1 }}>{children}</View>
    </ScrollView>
  );
}

type FilaProps = { children: ReactNode; encabezado?: boolean; alTocar?: () => void; etiqueta?: string };

export function Fila({ children, encabezado = false, alTocar, etiqueta }: FilaProps) {
  const estilo = [styles.fila, encabezado ? styles.encabezado : null];
  if (!alTocar) return <View style={estilo}>{children}</View>;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={etiqueta} onPress={alTocar} style={estilo}>
      {children}
    </Pressable>
  );
}

export function Celda({ texto, ancho = 1, negrita = false }: { texto: string; ancho?: number; negrita?: boolean }) {
  return <Text style={[styles.celda, { flex: ancho }, negrita ? styles.negrita : null]}>{texto}</Text>;
}

export function CeldaAcciones({ children }: { children: ReactNode }) {
  return <View style={styles.acciones}>{children}</View>;
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colores.linea },
  encabezado: { borderBottomWidth: 2, borderBottomColor: colores.verdeNoche },
  acciones: { flex: 1, alignItems: 'flex-start' },
  celda: { fontFamily: letra.normal, fontSize: 15, color: colores.verdeNoche },
  negrita: { fontFamily: letra.negrita },
});
