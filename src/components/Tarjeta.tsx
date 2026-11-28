import { StyleSheet, Text, View } from 'react-native';

import { colores, letra } from '@/lib/tema';

// Tarjeta de árbitro: amarilla si debe, verde si está al día. Chica va plana, para las listas.
export function Tarjeta({ debe, chica = false }: { debe: boolean; chica?: boolean }) {
  return (
    <View style={[chica ? styles.chica : styles.grande, { backgroundColor: debe ? colores.amarilla : colores.verde }]}>
      <Text style={[chica ? styles.textoChica : styles.texto, { color: debe ? colores.verdeNoche : colores.blanco }]}>{debe ? 'Debe' : 'Al día'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grande: {
    position: 'absolute',
    bottom: 14,
    right: 18,
    width: 58,
    height: 78,
    borderRadius: 5,
    borderWidth: 3,
    borderColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '7deg' }],
  },
  texto: { fontFamily: letra.extra, fontSize: 15 },
  chica: { alignSelf: 'flex-start', minHeight: 28, paddingHorizontal: 10, borderRadius: 3, justifyContent: 'center' },
  textoChica: { fontFamily: letra.negrita, fontSize: 14 },
});
