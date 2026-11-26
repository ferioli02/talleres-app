import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colores, letra } from '@/lib/tema';

type Props = {
  texto: string;
  onPress: () => void;
  variante?: 'principal' | 'secundario';
  cargando?: boolean;
  deshabilitado?: boolean;
  etiqueta?: string;
};

export function Boton({ texto, onPress, variante = 'principal', cargando = false, deshabilitado = false, etiqueta }: Props) {
  const principal = variante === 'principal';
  const color = principal ? colores.blanco : colores.verdeNoche;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: cargando || deshabilitado, busy: cargando }}
      disabled={cargando || deshabilitado}
      onPress={onPress}
      style={[styles.boton, principal ? styles.principal : styles.secundario]}
    >
      <Text style={[styles.texto, { color }]}>{texto}</Text>
      {cargando ? <ActivityIndicator size="small" color={color} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boton: {
    minHeight: 48,
    borderRadius: 6,
    paddingHorizontal: 20,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  principal: { backgroundColor: colores.verde },
  secundario: { borderWidth: 1, borderColor: colores.verde },
  texto: { fontFamily: letra.negrita, fontSize: 16 },
});
