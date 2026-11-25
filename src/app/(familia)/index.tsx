import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Carnet } from '@/components/Carnet';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import { formatearMonto } from '@/lib/formato';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Chico = {
  chico_id: string;
  nombre: string | null;
  apellido: string | null;
  categoria: string | null;
  numero_socio: number | null;
  estado_chico: string | null;
  monto_cuota: number | null;
};

function estado(c: Chico): string {
  if (c.estado_chico === 'baja') return 'Dado de baja';
  return c.numero_socio == null ? 'Pendiente de aprobación' : '';
}

export default function Inicio() {
  const { nombre, salir } = useSesion();
  const [chicos, setChicos] = useState<Chico[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    const mio = ++pedido.current;
    setError(null);
    let resultado;
    try {
      resultado = await supabase.rpc('mis_chicos');
    } catch {
      resultado = { data: null, error: { message: '' } };
    }
    if (mio !== pedido.current) return;
    if (resultado.error) setError(mensajeDeError(resultado.error));
    else setChicos((resultado.data ?? []) as Chico[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  return (
    <Pantalla>
      <Encabezado titulo={nombre && !nombre.includes('@') ? `Hola, ${nombre}` : 'Hola'} />
      {error ? (
        <>
          <Text accessibilityRole="alert" style={styles.texto}>
            {error}
          </Text>
          <Boton texto="Reintentar" variante="secundario" onPress={cargar} />
        </>
      ) : chicos === null ? (
        <ActivityIndicator accessibilityLabel="Cargando" color={colores.verde} />
      ) : (
        <>
          {chicos
            .filter((c) => c.estado_chico === 'activo' && c.numero_socio != null)
            .map((c) => (
              <Carnet key={c.chico_id} nombre={c.nombre ?? ''} apellido={c.apellido ?? ''} categoria={c.categoria} numeroSocio={c.numero_socio as number} />
            ))}
          {chicos.length === 0 ? (
            <Text style={styles.texto}>Todavía no cargaste a ningún chico.</Text>
          ) : (
            <View>
              <Text accessibilityRole="header" style={styles.titulo}>
                Tus chicos
              </Text>
              {chicos.map((c) => (
                <View key={c.chico_id} style={styles.fila}>
                  <Text style={styles.nombre}>{c.nombre ? `${c.nombre} ${c.apellido ?? ''}`.trim() : 'Chico pendiente de revisión'}</Text>
                  {estado(c) ? <Text style={styles.texto}>{estado(c)}</Text> : null}
                  {c.categoria && !estado(c) ? <Text style={styles.texto}>{`Categoría ${c.categoria}`}</Text> : null}
                  {c.monto_cuota != null && !estado(c) ? <Text style={styles.texto}>{formatearMonto(c.monto_cuota)}</Text> : null}
                </View>
              ))}
            </View>
          )}
          <Boton texto="Agregar chico" onPress={() => router.push('/(familia)/agregar')} />
        </>
      )}
      <Enlace texto="Cerrar sesión" onPress={salir} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  titulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche, marginBottom: 4 },
  fila: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colores.linea, gap: 2 },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
