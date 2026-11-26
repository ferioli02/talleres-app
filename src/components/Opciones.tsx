import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colores, letra } from '@/lib/tema';

type Props = {
  etiqueta: string;
  opciones: { id: number; texto: string }[];
  valor: number | null;
  alElegir: (id: number) => void;
};

// Lista de opciones para tocar: la elegida va en verde.
export function Opciones({ etiqueta, opciones, valor, alElegir }: Props) {
  return (
    <View style={styles.grupo}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View style={styles.lista}>
        {opciones.map((o) => {
          const elegida = o.id === valor;
          return (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityLabel={`${etiqueta} ${o.texto}`}
              accessibilityState={{ selected: elegida }}
              onPress={() => alElegir(o.id)}
              style={[styles.opcion, elegida ? styles.elegida : null]}
            >
              <Text style={[styles.texto, { color: elegida ? colores.blanco : colores.verdeNoche }]}>{o.texto}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: { gap: 6 },
  etiqueta: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
  lista: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcion: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 4, borderWidth: 1, borderColor: colores.linea },
  elegida: { backgroundColor: colores.verde, borderColor: colores.verde },
  texto: { fontFamily: letra.negrita, fontSize: 15 },
});
