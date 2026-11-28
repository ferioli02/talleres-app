import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Opciones } from '@/components/Opciones';
import { Celda, Fila, Tabla } from '@/components/Tabla';
import { lineaActividad, nombreTipo, type Detalle } from '@/lib/actividad';
import { useCarga } from '@/lib/carga';
import { formatearFecha, leerFecha } from '@/lib/formato';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Registro = { id: number; fecha: string; persona: string; tipo: string; detalle: Detalle };
type Opcion = { personas: { id: string; persona: string }[]; tipos: { tipo: string }[] };
type Filtros = { persona: string | null; tipo: string | null; desde: string | null; hasta: string | null };

const LIMITE = 200;

async function leerOpciones() {
  const [p, t] = await Promise.all([supabase.rpc('personas_actividad'), supabase.rpc('tipos_actividad')]);
  const error = p.error ?? t.error;
  return error ? { data: null, error } : { data: { personas: p.data as Opcion['personas'], tipos: t.data as Opcion['tipos'] }, error: null };
}

// El registro solo se mira: acá no hay nada para editar ni para borrar.
export default function Actividad() {
  const [filtros, setFiltros] = useState<Filtros>({ persona: null, tipo: null, desde: null, hasta: null });
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [fechaMala, setFechaMala] = useState<string | null>(null);

  const leer = useCallback(
    () => supabase.rpc('ver_actividad', { p_persona: filtros.persona, p_tipo: filtros.tipo, p_desde: filtros.desde, p_hasta: filtros.hasta, p_limite: LIMITE }),
    [filtros],
  );
  const { datos, error, recargar } = useCarga<Registro[]>(leer);
  const { datos: opciones } = useCarga<Opcion>(leerOpciones);

  const filtrarFechas = () => {
    const d = desde.trim() ? leerFecha(desde) : null;
    const h = hasta.trim() ? leerFecha(hasta) : null;
    if ((desde.trim() && !d) || (hasta.trim() && !h)) return setFechaMala('Revisá las fechas. Escribilas como 27/11/2026.');
    setFechaMala(null);
    setFiltros((f) => ({ ...f, desde: d, hasta: h }));
  };

  const personas = [{ id: 0, texto: 'Todas', valor: null as string | null }, ...(opciones?.personas ?? []).map((p, i) => ({ id: i + 1, texto: p.persona, valor: p.id as string | null }))];
  const tipos = [{ id: 0, texto: 'Todos', valor: null as string | null }, ...(opciones?.tipos ?? []).map((t, i) => ({ id: i + 1, texto: nombreTipo(t.tipo), valor: t.tipo as string | null }))];

  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Actividad
      </Text>
      <Opciones etiqueta="Persona" opciones={personas} valor={personas.find((p) => p.valor === filtros.persona)?.id ?? 0} alElegir={(id) => setFiltros((f) => ({ ...f, persona: personas[id].valor }))} />
      <Opciones etiqueta="Tipo" opciones={tipos} valor={tipos.find((t) => t.valor === filtros.tipo)?.id ?? 0} alElegir={(id) => setFiltros((f) => ({ ...f, tipo: tipos[id].valor }))} />
      <View style={styles.fechas}>
        <View style={styles.fecha}>
          <Campo etiqueta="Desde (día/mes/año)" valor={desde} alCambiar={setDesde} />
        </View>
        <View style={styles.fecha}>
          <Campo etiqueta="Hasta (día/mes/año)" valor={hasta} alCambiar={setHasta} error={fechaMala ?? undefined} />
        </View>
      </View>
      <View style={styles.botones}>
        <Boton texto="Filtrar por fecha" variante="secundario" onPress={filtrarFechas} />
      </View>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : datos.length === 0 ? (
        <Text style={styles.texto}>No hay actividad con esos filtros.</Text>
      ) : (
        <>
          {datos.length >= LIMITE ? <Text style={styles.texto}>{`Se muestran los últimos ${LIMITE}. Filtrá por fecha para ver los anteriores.`}</Text> : null}
          <Tabla minimo={680}>
            <Fila encabezado>
              <Celda texto="Fecha" ancho={1.2} negrita />
              <Celda texto="Persona" ancho={1.6} negrita />
              <Celda texto="Qué pasó" ancho={3.2} negrita />
            </Fila>
            {datos.map((r) => (
              <Fila key={r.id}>
                <Celda texto={formatearFecha(r.fecha)} ancho={1.2} />
                <Celda texto={r.persona} ancho={1.6} />
                <Celda texto={lineaActividad(r.tipo, r.detalle)} ancho={3.2} />
              </Fila>
            ))}
          </Tabla>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  fechas: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  fecha: { flexGrow: 1, flexBasis: 200, maxWidth: 260 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
