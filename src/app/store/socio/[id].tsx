import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Carga } from '@/components/Carga';
import { Deuda, type Cargo } from '@/components/Deuda';
import { Enlace } from '@/components/Enlace';
import { useCarga } from '@/lib/carga';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

// El nombre y el número vienen de la lista: el store no lee la tabla de chicos.
export default function Socio() {
  const { id, nombre, socio } = useLocalSearchParams<{ id: string; nombre?: string; socio?: string }>();
  const leer = useCallback(() => supabase.rpc('estado_cuenta', { p_chico: id }), [id]);
  const { datos, error, recargar } = useCarga<Cargo[]>(leer);

  return (
    <View style={styles.pantalla}>
      <View style={styles.volver}>
        <Enlace texto="Volver a la lista" href="/store" />
      </View>
      <Text accessibilityRole="header" style={styles.titulo}>
        {nombre ?? 'Socio'}
      </Text>
      {socio ? <Text style={styles.texto}>{`Socio ${socio}`}</Text> : null}
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {datos ? <Deuda chicoId={id} cargos={datos} alTerminar={recargar} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  volver: { alignSelf: 'flex-start' },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
