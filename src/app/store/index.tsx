import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Opciones } from '@/components/Opciones';
import { ResumenCobranza } from '@/components/ResumenCobranza';
import { Celda, Fila, Tabla } from '@/components/Tabla';
import { Tarjeta } from '@/components/Tarjeta';
import { useCarga } from '@/lib/carga';
import { formatearMonto } from '@/lib/formato';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Socio = { chico_id: string; numero_socio: number; apellido: string; nombre: string; dni: string; categoria: string | null; debe: boolean; deuda: number };

const filtros = [
  { id: 0, texto: 'Todos' },
  { id: 1, texto: 'Deben' },
  { id: 2, texto: 'Al día' },
];

export default function Cuotas() {
  const [texto, setTexto] = useState('');
  const [filtro, setFiltro] = useState(0);
  // La búsqueda (nombre, número de socio o DNI completo) la hace la base: el DNI no está en la pantalla.
  const buscado = useRef('');
  const leer = useCallback(() => supabase.rpc('estado_socios', { p_texto: buscado.current.trim() || null }), []);
  const { datos, error, recargar } = useCarga<Socio[]>(leer);

  const buscar = () => {
    buscado.current = texto;
    recargar();
  };

  const filas = (datos ?? []).filter((s) => filtro === 0 || (filtro === 1) === s.debe);

  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Cuotas
      </Text>
      <ResumenCobranza />
      <View style={styles.buscador}>
        <Campo etiqueta="Buscar por nombre, número de socio o DNI" valor={texto} alCambiar={setTexto} />
        <View style={styles.botones}>
          <Boton texto="Buscar" onPress={buscar} />
        </View>
      </View>
      <Opciones etiqueta="Mostrar" opciones={filtros} valor={filtro} alElegir={setFiltro} />
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : filas.length === 0 ? (
        <Text style={styles.sinFilas}>No hay socios para mostrar.</Text>
      ) : (
        <Tabla minimo={580}>
          <Fila encabezado>
            <Celda texto="Nombre" ancho={2} negrita />
            <Celda texto="Cuota" ancho={1.4} negrita />
            <Celda texto="Socio" ancho={0.6} negrita />
            <Celda texto="DNI" ancho={1.2} negrita />
            <Celda texto="Categoría" ancho={0.9} negrita />
          </Fila>
          {filas.map((s) => (
            <Fila
              key={s.chico_id}
              etiqueta={`${s.apellido}, ${s.nombre}`}
              alTocar={() => router.push({ pathname: '/store/socio/[id]', params: { id: s.chico_id, nombre: `${s.apellido}, ${s.nombre}`, socio: String(s.numero_socio) } })}
            >
              <Celda texto={`${s.apellido}, ${s.nombre}`} ancho={2} negrita />
              <View style={styles.estado}>
                <Tarjeta debe={s.debe} chica />
                {s.debe && s.deuda > 0 ? <Text style={styles.deuda}>{formatearMonto(s.deuda)}</Text> : null}
              </View>
              <Celda texto={String(s.numero_socio)} ancho={0.6} />
              <Celda texto={s.dni} ancho={1.2} />
              <Celda texto={s.categoria ?? '-'} ancho={0.9} />
            </Fila>
          ))}
        </Tabla>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  buscador: { maxWidth: 440, gap: 12 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sinFilas: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  estado: { flex: 1.4, gap: 4 },
  deuda: { fontFamily: letra.negrita, fontSize: 14, color: colores.verdeNoche },
});
