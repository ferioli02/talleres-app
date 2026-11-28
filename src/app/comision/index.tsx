import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Carga } from '@/components/Carga';
import { Confirmar } from '@/components/Confirmar';
import { MarcaDatos } from '@/components/MarcaDatos';
import { Opciones } from '@/components/Opciones';
import { ResumenCobranza } from '@/components/ResumenCobranza';
import { useAccion, useCarga } from '@/lib/carga';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Pendiente = { tipo: 'chico' | 'adulto'; chico_id: string; chico: string; adulto_id: string | null; adulto: string | null; datos_coinciden: boolean | null };
type Datos = { pendientes: Pendiente[]; categorias: { id: number; nombre: string }[]; tipos: { id: number; nombre: string }[] };
type Accion = ReturnType<typeof useAccion>;

async function leer() {
  const [p, c, t] = await Promise.all([
    supabase.rpc('pendientes'),
    supabase.from('categorias').select('id, nombre').order('id'),
    supabase.from('tipos_cuota').select('id, nombre').eq('activo', true).order('nombre'),
  ]);
  const error = p.error ?? c.error ?? t.error;
  if (error) return { data: null, error };
  return { data: { pendientes: p.data as Pendiente[], categorias: c.data as Datos['categorias'], tipos: t.data as Datos['tipos'] }, error: null };
}

function FilaChico({ p, datos, accion }: { p: Pendiente; datos: Datos; accion: Accion }) {
  const [categoria, setCategoria] = useState<number | null>(null);
  const [tipo, setTipo] = useState<number | null>(null);
  const [falta, setFalta] = useState(false);
  const clave = `chico-${p.chico_id}`;
  const aprobar = () => {
    if (categoria == null || tipo == null) return setFalta(true);
    setFalta(false);
    accion.ejecutar(clave, () => supabase.rpc('aprobar_chico', { p_chico: p.chico_id, p_categoria: categoria, p_tipo_cuota: tipo }));
  };
  return (
    <View style={styles.fila}>
      <Text style={styles.nombre}>{p.chico}</Text>
      <Text style={styles.texto}>{p.adulto ? `Chico nuevo cargado por ${p.adulto}` : 'Chico nuevo'}</Text>
      <Opciones etiqueta="Categoría" opciones={datos.categorias.map((c) => ({ id: c.id, texto: c.nombre }))} valor={categoria} alElegir={setCategoria} />
      <Opciones etiqueta="Cuota" opciones={datos.tipos.map((t) => ({ id: t.id, texto: t.nombre }))} valor={tipo} alElegir={setTipo} />
      <Aviso texto={falta ? 'Elegí la categoría y el tipo de cuota.' : accion.errores[clave]} />
      <View style={styles.botones}>
        <Boton texto="Aprobar" etiqueta={`Aprobar a ${p.chico}`} cargando={accion.haciendo === clave} onPress={aprobar} />
      </View>
    </View>
  );
}

function FilaAdulto({ p, accion }: { p: Pendiente; accion: Accion }) {
  const clave = `adulto-${p.chico_id}-${p.adulto_id}`;
  const nombre = p.adulto ?? 'un adulto';
  const args = { p_adulto: p.adulto_id as string, p_chico: p.chico_id };
  return (
    <View style={styles.fila}>
      <Text style={styles.nombre}>{p.chico}</Text>
      <Text style={styles.texto}>{`${p.adulto ?? 'Un adulto'} quiere sumarse como adulto`}</Text>
      {p.datos_coinciden === false ? <MarcaDatos /> : null}
      <Aviso texto={accion.errores[clave]} />
      <View style={styles.botones}>
        <Boton texto="Aprobar" etiqueta={`Aprobar a ${nombre} como adulto de ${p.chico}`} cargando={accion.haciendo === clave} onPress={() => accion.ejecutar(clave, () => supabase.rpc('aprobar_vinculo', args))} />
        <Confirmar texto="Rechazar" etiqueta={`Rechazar a ${nombre} como adulto de ${p.chico}`} cargando={accion.haciendo === clave} alConfirmar={() => accion.ejecutar(clave, () => supabase.rpc('rechazar_vinculo', args))} />
      </View>
    </View>
  );
}

export default function Pendientes() {
  const { datos, error, recargar } = useCarga<Datos>(leer);
  const accion = useAccion(recargar);
  return (
    <View style={styles.pantalla}>
      <ResumenCobranza />
      <Text accessibilityRole="header" style={styles.titulo}>
        Pendientes
      </Text>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : datos.pendientes.length === 0 ? (
        <Text style={styles.texto}>No hay nada para revisar.</Text>
      ) : (
        <View>
          {datos.pendientes.map((p) =>
            p.tipo === 'chico' ? (
              <FilaChico key={`chico-${p.chico_id}`} p={p} datos={datos} accion={accion} />
            ) : (
              <FilaAdulto key={`adulto-${p.chico_id}-${p.adulto_id}`} p={p} accion={accion} />
            ),
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 32 },
  titulo: { fontFamily: letra.extra, fontSize: 22, color: colores.verdeNoche },
  fila: { gap: 10, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colores.linea },
  nombre: { fontFamily: letra.negrita, fontSize: 18, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  botones: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
