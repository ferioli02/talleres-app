import { Link, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colores, letra } from '@/lib/tema';

type Props = { texto: string; href?: Href; onPress?: () => void; deshabilitado?: boolean };

export function Enlace({ texto, href, onPress, deshabilitado = false }: Props) {
  const enlace = (
    <Pressable
      accessibilityRole={href ? 'link' : 'button'}
      accessibilityState={{ disabled: deshabilitado }}
      disabled={deshabilitado}
      onPress={onPress}
      style={styles.toque}
    >
      <Text style={styles.texto}>{texto}</Text>
    </Pressable>
  );
  return href ? (
    <Link href={href} asChild>
      {enlace}
    </Link>
  ) : (
    enlace
  );
}

const styles = StyleSheet.create({
  toque: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  texto: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche, textDecorationLine: 'underline' },
});
