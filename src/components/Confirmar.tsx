import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { colores, letra } from '@/lib/tema';

type Props = { texto: string; etiqueta?: string; pregunta?: string; cargando: boolean; deshabilitado?: boolean; alConfirmar: () => Promise<unknown> };

// Botón que pide confirmar en la misma fila, sin ventanas del navegador.
export function Confirmar({ texto, etiqueta, pregunta = '¿Seguro?', cargando, deshabilitado, alConfirmar }: Props) {
  const [pidiendo, setPidiendo] = useState(false);
  if (!pidiendo) {
    return <Boton texto={texto} etiqueta={etiqueta} variante="secundario" deshabilitado={deshabilitado} onPress={() => setPidiendo(true)} />;
  }
  return (
    <View style={styles.fila}>
      <Text style={styles.texto}>{pregunta}</Text>
      <Boton
        texto="Confirmar"
        etiqueta={`Confirmar: ${etiqueta ?? texto}`}
        cargando={cargando}
        deshabilitado={deshabilitado}
        onPress={async () => {
          await alConfirmar();
          setPidiendo(false);
        }}
      />
      <Boton texto="Cancelar" variante="secundario" onPress={() => setPidiendo(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  texto: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
});
