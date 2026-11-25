import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colores, letra } from '@/lib/tema';

type Props = {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  tipo?: 'texto' | 'mail' | 'clave' | 'numero';
  error?: string;
};

export function Campo({ etiqueta, valor, alCambiar, tipo = 'texto', error }: Props) {
  return (
    <View style={styles.campo}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <TextInput
        accessibilityLabel={etiqueta}
        value={valor}
        onChangeText={alCambiar}
        secureTextEntry={tipo === 'clave'}
        keyboardType={tipo === 'mail' ? 'email-address' : tipo === 'numero' ? 'numeric' : 'default'}
        autoCapitalize={tipo === 'texto' ? 'words' : 'none'}
        autoCorrect={false}
        style={[styles.entrada, error ? styles.conError : null]}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  campo: { gap: 6 },
  etiqueta: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
  entrada: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colores.linea,
    borderRadius: 6,
    paddingHorizontal: 12,
    fontFamily: letra.normal,
    fontSize: 16,
    color: colores.verdeNoche,
    backgroundColor: colores.blanco,
  },
  conError: { borderColor: colores.verdeNoche, borderWidth: 2 },
  error: { fontFamily: letra.negrita, fontSize: 14, color: colores.verdeNoche },
});
