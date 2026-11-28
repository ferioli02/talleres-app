import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

// Avisa que el reglamento cambió desde que la familia lo aceptó. No hay que aceptar de nuevo: alcanza con leerlo.
export function AvisoReglamento() {
  const [cambio, setCambio] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('reglamento_vigente').then(({ data }) => {
      if (vivo) setCambio(((data ?? []) as { cambio_desde_que_acepte: boolean }[])[0]?.cambio_desde_que_acepte === true);
    });
    return () => {
      vivo = false;
    };
  }, []);
  if (!cambio) return null;
  const leer = async () => {
    const { error } = await supabase.rpc('marcar_reglamento_visto');
    if (!error) setCambio(false);
    router.push('/familia/reglamento');
  };
  return (
    <Pressable accessibilityRole="link" onPress={leer} style={styles.aviso}>
      <Text style={styles.texto}>El reglamento cambió. Leelo acá.</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  aviso: { minHeight: 48, justifyContent: 'center', paddingLeft: 12, borderLeftWidth: 4, borderLeftColor: colores.amarilla },
  texto: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche, textDecorationLine: 'underline' },
});
