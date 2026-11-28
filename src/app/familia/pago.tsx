import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { Boton } from '@/components/Boton';
import { Encabezado } from '@/components/Encabezado';
import { Pantalla } from '@/components/Pantalla';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

const CADA = 3000;
const VECES = 20; // un minuto

// Vuelta de Mercado Pago: el pago vale cuando llega el aviso al servidor, así que se consulta un rato.
export default function VueltaDelPago() {
  const { intento } = useLocalSearchParams<{ intento?: string }>();
  const [estado, setEstado] = useState<'confirmando' | 'acreditado' | 'devolver' | 'sin_acreditar'>(intento ? 'confirmando' : 'sin_acreditar');

  useEffect(() => {
    if (!intento) return;
    let vez = 0;
    let reloj: ReturnType<typeof setTimeout>;
    let activo = true;
    const consultar = async () => {
      const r = await Promise.resolve(supabase.rpc('estado_intento', { p_intento: intento })).catch(() => ({ data: null }));
      if (!activo) return;
      if (r.data === 'aprobado') return setEstado('acreditado');
      if (r.data === 'devolver') return setEstado('devolver');
      if (r.data === 'rechazado' || ++vez >= VECES) return setEstado('sin_acreditar');
      reloj = setTimeout(consultar, CADA);
    };
    consultar();
    return () => {
      activo = false;
      clearTimeout(reloj);
    };
  }, [intento]);

  return (
    <Pantalla>
      <Encabezado titulo={estado === 'acreditado' ? 'Pago acreditado' : 'Tu pago'} />
      {estado === 'confirmando' ? (
        <>
          <Text style={styles.texto}>Estamos confirmando tu pago…</Text>
          <ActivityIndicator accessibilityLabel="Cargando" color={colores.verde} />
        </>
      ) : estado === 'devolver' ? (
        <Text style={styles.texto}>Recibimos tu pago, pero esos cargos ya estaban pagados. La comisión te va a devolver la plata.</Text>
      ) : estado === 'sin_acreditar' ? (
        <Text style={styles.texto}>Todavía no se acreditó. Si pagaste, se va a ver en unos minutos.</Text>
      ) : null}
      <Boton texto="Volver al inicio" variante="secundario" onPress={() => router.replace('/familia')} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
